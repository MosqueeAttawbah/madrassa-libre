// Client PayPal (API REST « Orders v2 ») : paiement en une fois, capturé par NOTRE serveur.
// Secrets (jamais dans l'application) : PAYPAL_CLIENT_ID, PAYPAL_CLIENT_SECRET,
// PAYPAL_API_URL (facultatif : https://api-m.paypal.com par défaut, https://api-m.sandbox.paypal.com pour les essais).
//
// Sécurité :
//  - la commande est créée ici, avec le montant calculé ici (jamais celui du navigateur) ;
//  - la famille approuve le paiement chez PayPal ; l'argent n'est pris QUE lorsque notre serveur « capture » la commande,
//    après avoir relu la commande chez PayPal et vérifié qu'elle correspond au paiement prévu (montant, devise, référence) ;
//  - si la famille ferme la page avant la capture, rien n'est débité : pas besoin de webhook ;
//  - aucune donnée bancaire ne transite par l'application ni par la structure.
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2'
import { env } from './commun.ts'

const base = () => (Deno.env.get('PAYPAL_API_URL') ?? 'https://api-m.paypal.com').replace(/\/+$/, '')

let jeton: { valeur: string; expire: number } | null = null
async function jetonPayPal(): Promise<string> {
  if (jeton && jeton.expire > Date.now() + 60_000) return jeton.valeur
  const r = await fetch(`${base()}/v1/oauth2/token`, {
    method: 'POST',
    headers: { Authorization: `Basic ${btoa(`${env('PAYPAL_CLIENT_ID')}:${env('PAYPAL_CLIENT_SECRET')}`)}`, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: 'grant_type=client_credentials',
  })
  const texte = await r.text()
  if (!r.ok) throw new Error(`PayPal OAuth2 : ${r.status} ${texte.slice(0, 300)}`)
  const j = JSON.parse(texte) as { access_token: string; expires_in: number }
  jeton = { valeur: j.access_token, expire: Date.now() + j.expires_in * 1000 }
  return jeton.valeur
}

async function appel<T>(chemin: string, init: RequestInit = {}): Promise<T> {
  const r = await fetch(`${base()}${chemin}`, {
    ...init,
    headers: { Authorization: `Bearer ${await jetonPayPal()}`, 'Content-Type': 'application/json', ...(init.headers ?? {}) },
  })
  const texte = await r.text()
  if (!r.ok) throw new Error(`PayPal ${chemin} : ${r.status} ${texte.slice(0, 300)}`)
  return (texte ? JSON.parse(texte) : {}) as T
}

interface Montant { currency_code: string; value: string }
interface Capture { id: string; status: string; amount: Montant; create_time?: string }
interface Commande {
  id: string
  status: string
  links?: { href: string; rel: string }[]
  purchase_units?: { custom_id?: string; amount?: Montant; payments?: { captures?: Capture[] } }[]
}

const versCentimes = (m?: Montant) => (m && m.currency_code === 'EUR' ? Math.round(Number(m.value) * 100) : NaN)

/** Crée la commande PayPal et renvoie l'adresse où la famille approuve le paiement. */
export async function creerCommande(p: {
  paiementId: string; montantCents: number; libelle: string; marque: string; retour: string; annulation: string
}): Promise<{ id: string; redirectUrl: string }> {
  const c = await appel<Commande>('/v2/checkout/orders', {
    method: 'POST',
    headers: { 'PayPal-Request-Id': `creer-${p.paiementId}` },
    body: JSON.stringify({
      intent: 'CAPTURE',
      purchase_units: [{
        reference_id: p.paiementId, custom_id: p.paiementId, description: p.libelle.slice(0, 127),
        amount: { currency_code: 'EUR', value: (p.montantCents / 100).toFixed(2) },
      }],
      payment_source: { paypal: { experience_context: {
        brand_name: p.marque.slice(0, 127), locale: 'fr-FR', user_action: 'PAY_NOW', shipping_preference: 'NO_SHIPPING',
        return_url: p.retour, cancel_url: p.annulation,
      } } },
    }),
  })
  const lien = c.links?.find((l) => l.rel === 'payer-action' || l.rel === 'approve')?.href
  if (!lien) throw new Error('PayPal : lien d\'approbation absent de la réponse')
  return { id: c.id, redirectUrl: lien }
}

/**
 * Au retour de la famille : relit la commande chez PayPal, la capture si elle a été approuvée,
 * vérifie montant / devise / référence, puis enregistre le paiement (« à valider ») en base.
 */
export async function verifierEtCapturer(db: SupabaseClient, ligne: { id: string; paypal_order_id: string; montant_cents: number }): Promise<string> {
  let c = await appel<Commande>(`/v2/checkout/orders/${encodeURIComponent(ligne.paypal_order_id)}`)
  const unite = c.purchase_units?.[0]
  if (unite?.custom_id !== ligne.id || versCentimes(unite?.amount) !== ligne.montant_cents) {
    throw new Error('Commande PayPal non conforme au paiement prévu')
  }
  if (c.status === 'APPROVED') {
    c = await appel<Commande>(`/v2/checkout/orders/${encodeURIComponent(ligne.paypal_order_id)}/capture`, {
      method: 'POST', headers: { 'PayPal-Request-Id': `capture-${ligne.id}` }, body: '{}',
    })
  }
  if (c.status !== 'COMPLETED') return c.status === 'VOIDED' ? 'ECHEC' : 'EN_ATTENTE'
  const capture = c.purchase_units?.[0]?.payments?.captures?.find((x) => x.status === 'COMPLETED')
  if (!capture) return 'EN_ATTENTE'     // capture en cours d'examen chez PayPal (PENDING) : rien d'enregistré pour l'instant
  const montant = versCentimes(capture.amount)
  if (montant !== ligne.montant_cents) throw new Error('Montant capturé différent du montant prévu')
  const { error } = await db.rpc('enregistrer_paiement_paypal', {
    p_paiement: ligne.id, p_order_id: ligne.paypal_order_id, p_capture_id: capture.id, p_montant_cents: montant, p_date: capture.create_time ?? null,
  })
  if (error) throw new Error(error.message)
  return 'PAYE'
}
