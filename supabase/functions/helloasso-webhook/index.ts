// Fonction Edge « helloasso-webhook » (équivalent de /api/payments/helloasso/webhook)
// URL à déclarer dans HelloAsso (Mon compte → Intégrations et API → Notifications) :
//   https://<projet>.supabase.co/functions/v1/helloasso-webhook?cle=<HELLOASSO_WEBHOOK_SECRET>
// Déploiement SANS vérification JWT (HelloAsso n'envoie pas de jeton Supabase) :
//   supabase functions deploy helloasso-webhook --no-verify-jwt
//
// Sécurité, en profondeur :
//  1. secret d'URL comparé en temps constant (rejette les appels anonymes) ;
//  2. le contenu de la notification n'est JAMAIS cru : on n'en tire que des identifiants, puis les prélèvements
//     (montants, états) sont relus directement auprès de l'API HelloAsso avec notre jeton ;
//  3. enregistrement atomique et idempotent en base (rejouer la notification ne crée pas de doublon) ;
//  4. chaque montant doit figurer dans l'échéancier calculé par nos soins, et le cumul ne peut dépasser le total.
// Paiement en plusieurs fois : HelloAsso notifie chaque prélèvement (événement « Payment ») ; on retrouve
// l'intention par nos métadonnées, par l'identifiant d'intention ou par le numéro de commande.
import { cors, egalConstant, env, json, serviceClient } from '../_shared/commun.ts'
import { type CommandeLibre, enregistrerCommandeLibre, enregistrerInscriptionEnLigne, verifierEtEnregistrer } from '../_shared/helloasso.ts'

type Obj = Record<string, unknown>
const num = (v: unknown) => (v === undefined || v === null || v === '' ? NaN : Number(v))

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'Méthode non autorisée' }, 405)

  const cle = new URL(req.url).searchParams.get('cle') ?? ''
  if (!egalConstant(cle, env('HELLOASSO_WEBHOOK_SECRET'))) return json({ error: 'Non autorisé' }, 401)

  let notif: { eventType?: string; data?: Obj; metadata?: Record<string, string> }
  try { notif = await req.json() } catch { return json({ error: 'Corps invalide' }, 400) }
  if (notif.eventType !== 'Order' && notif.eventType !== 'Payment') return json({ ignore: notif.eventType ?? 'inconnu' })

  const data = notif.data ?? {}
  const order = (data.order as Obj | undefined) ?? {}
  const paiementId = notif.metadata?.paiement_id ?? (data.meta as Record<string, string> | undefined)?.paiement_id
  const intentId = num(data.checkoutIntentId ?? order.checkoutIntentId)
  const orderId = num(notif.eventType === 'Order' ? data.id : order.id)

  const db = serviceClient()
  // Lien fixe (formulaire de paiement de l'association) : commande à rattacher à une famille par le secrétariat
  const formulaire = Deno.env.get('HELLOASSO_FORM_SLUG') ?? 'madrassa'
  const slug = (data.formSlug ?? order.formSlug) as string | undefined
  // Formulaire d'INSCRIPTION en ligne (07/12/2026, facultatif) : chaque enfant devient une demande « Nouvel élève »
  const formInscription = Deno.env.get('HELLOASSO_FORM_INSCRIPTION')
  if (formInscription && slug === formInscription) {
    if (notif.eventType !== 'Order' || !Number.isFinite(orderId)) return json({ ignore: 'inscription : seule la commande compte' })
    try { return json({ statut: await enregistrerInscriptionEnLigne(db, orderId, formInscription, data as never) }) }
    catch (e) { console.error('Webhook HelloAsso (inscription)', e); return json({ error: 'Traitement impossible' }, 500) }
  }
  if (slug === formulaire && Number.isFinite(orderId)) {
    // Commande telle que notifiée (Order : data = la commande ; Payment : data = le paiement, avec sa commande)
    const secours: CommandeLibre = notif.eventType === 'Order' ? data as unknown as CommandeLibre : {
      id: orderId, date: (order.date ?? data.date) as string | undefined, formSlug: slug, payer: data.payer as CommandeLibre['payer'],
      items: data.items as CommandeLibre['items'], payments: [{ id: num(data.id), amount: num(data.amount), state: String(data.state ?? ''), date: data.date as string | undefined }],
    }
    try { return json({ statut: await enregistrerCommandeLibre(db, orderId, formulaire, secours) }) }
    catch (e) { console.error('Webhook HelloAsso (lien fixe)', e); return json({ error: 'Traitement impossible' }, 500) }
  }
  const select = () => db.from('paiements_en_ligne').select('id, checkout_intent_id, order_id, statut')
  let ligne = paiementId ? (await select().eq('id', paiementId).maybeSingle()).data : null
  if (!ligne && Number.isFinite(intentId)) ligne = (await select().eq('checkout_intent_id', intentId).maybeSingle()).data
  if (!ligne && Number.isFinite(orderId)) ligne = (await select().eq('order_id', orderId).maybeSingle()).data
  if (!ligne?.checkout_intent_id) return json({ ignore: 'intention inconnue' })   // 200 : rien à faire, pas de nouvel essai
  if (ligne.statut === 'PAYE') return json({ statut: 'PAYE' })

  try {
    const statut = await verifierEtEnregistrer(db, ligne.checkout_intent_id, ligne.order_id ?? (Number.isFinite(orderId) ? orderId : null))
    return json({ statut })
  } catch (e) {
    console.error('Webhook HelloAsso', e)
    return json({ error: 'Traitement impossible' }, 500)   // 500 : HelloAsso renverra la notification
  }
})
