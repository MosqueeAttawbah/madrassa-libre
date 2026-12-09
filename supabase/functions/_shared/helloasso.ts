// Client HelloAsso (API v5) : OAuth2 client_credentials avec renouvellement automatique,
// création d'intentions de paiement et vérification d'une commande.
// Secrets (jamais dans l'application) : HELLOASSO_CLIENT_ID, HELLOASSO_CLIENT_SECRET, HELLOASSO_ORG_SLUG,
// HELLOASSO_API_URL (https://api.helloasso.com, ou https://api.helloasso-sandbox.com pour les essais).
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2'
import { env } from './commun.ts'

const base = () => Deno.env.get('HELLOASSO_API_URL') ?? 'https://api.helloasso.com'

interface Jeton { access_token: string; refresh_token?: string; expires_in: number }

// 29/10 : le pare-feu Cloudflare de HelloAsso bloque (403 « Sorry, you have been blocked ») les sorties IPv6 des serveurs Supabase
// (AWS eu-west-3). Sur ce blocage, la requête est refaite en forçant l'IPv4 (Deno.createHttpClient, localAddress 0.0.0.0).
let clientIpv4: Deno.HttpClient | null | undefined
function ipv4(): Deno.HttpClient | null {
  if (clientIpv4 !== undefined) return clientIpv4
  try { clientIpv4 = Deno.createHttpClient({ localAddress: '0.0.0.0' }) } catch (e) { console.error('Client IPv4 indisponible', e); clientIpv4 = null }
  return clientIpv4
}
const bloqueCloudflare = (r: Response, texte: string) => r.status === 403 && /cloudflare/i.test(texte)
// L'IPv4 étant bloquée aussi, les appels passent par le relais Vercel (api/helloasso.js) quand HELLOASSO_RELAIS_URL est défini.
async function parRelais(relais: string, url: string, init: RequestInit): Promise<{ r: Response; texte: string }> {
  const u = new URL(url)
  const r = await fetch(relais, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-relais': env('HELLOASSO_RELAIS_SECRET') },
    body: JSON.stringify({ chemin: u.pathname + u.search, methode: init.method ?? 'GET', entetes: init.headers ?? {}, corps: init.body == null ? undefined : String(init.body) }),
  })
  return { r, texte: await r.text() }
}
/** fetch vers HelloAsso (par le relais Vercel s'il est configuré) ; si Cloudflare bloque, nouvel essai en IPv4. Renvoie la réponse et son texte. */
async function requete(url: string, init: RequestInit): Promise<{ r: Response; texte: string }> {
  const relais = Deno.env.get('HELLOASSO_RELAIS_URL')
  if (relais) return parRelais(relais, url, init)
  let r = await fetch(url, init)
  let texte = await r.text()
  const client = bloqueCloudflare(r, texte) ? ipv4() : null
  if (client) {
    r = await fetch(url, { ...init, client } as RequestInit)
    texte = await r.text()
    if (bloqueCloudflare(r, texte)) console.error('HelloAsso : bloqué par Cloudflare aussi en IPv4')
  }
  return { r, texte }
}
const court = (t: string) => (/cloudflare/i.test(t) ? 'bloqué par le pare-feu Cloudflare de HelloAsso' : t.slice(0, 500))

async function demanderJeton(params: Record<string, string>): Promise<Jeton> {
  const { r, texte } = await requete(`${base()}/oauth2/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(params),
  })
  if (!r.ok) throw new Error(`HelloAsso OAuth2 : ${r.status} ${court(texte)}`)
  return JSON.parse(texte) as Jeton
}

/**
 * Jeton d'accès valide, partagé entre les instances via la table helloasso_token (accès service uniquement).
 * Renouvelé par refresh_token 60 s avant expiration ; en cas d'échec, nouvelle authentification complète.
 */
export async function jetonHelloAsso(db: SupabaseClient): Promise<string> {
  const { data: cache } = await db.from('helloasso_token').select('*').eq('id', 1).maybeSingle()
  if (cache && new Date(cache.expire_le).getTime() - Date.now() > 60_000) return cache.access_token as string

  let jeton: Jeton | null = null
  if (cache?.refresh_token) {
    jeton = await demanderJeton({ grant_type: 'refresh_token', client_id: env('HELLOASSO_CLIENT_ID'), refresh_token: cache.refresh_token })
      .catch(() => null)
  }
  jeton ??= await demanderJeton({
    grant_type: 'client_credentials', client_id: env('HELLOASSO_CLIENT_ID'), client_secret: env('HELLOASSO_CLIENT_SECRET'),
  })
  await db.from('helloasso_token').upsert({
    id: 1, access_token: jeton.access_token, refresh_token: jeton.refresh_token ?? null,
    expire_le: new Date(Date.now() + jeton.expires_in * 1000).toISOString(),
  })
  return jeton.access_token
}

/** chemin relatif à l'organisation (« /checkout-intents ») ou absolu dans l'API (« //orders/123 »). */
export async function appel<T>(db: SupabaseClient, chemin: string, init: RequestInit = {}): Promise<T> {
  const url = chemin.startsWith('//') ? `${base()}/v5${chemin.slice(1)}` : `${base()}/v5/organizations/${env('HELLOASSO_ORG_SLUG')}${chemin}`
  const { r, texte } = await requete(url, {
    ...init,
    headers: { ...init.headers, Authorization: `Bearer ${await jetonHelloAsso(db)}`, 'Content-Type': 'application/json' },
  })
  if (!r.ok) throw new Error(`HelloAsso ${chemin} : ${r.status} ${court(texte)}`)
  return JSON.parse(texte) as T
}

export interface IntentionCreee { id: number; redirectUrl: string }

/**
 * Intention de paiement, en une fois ou en plusieurs échéances.
 * HelloAsso : initialAmount = 1re échéance (prélevée tout de suite), terms = échéances suivantes (prélèvements automatiques),
 * totalAmount = somme exacte de toutes les échéances.
 */
export function creerIntention(db: SupabaseClient, p: {
  montantCents: number; echeances: { date: string; montant_cents: number }[]; libelle: string; retour: string; annulation: string; erreur: string
  metadata: Record<string, string>; payeur?: { firstName: string; lastName: string; email: string }
}): Promise<IntentionCreee> {
  return appel<IntentionCreee>(db, '/checkout-intents', {
    method: 'POST',
    body: JSON.stringify({
      totalAmount: p.montantCents, initialAmount: p.echeances[0]!.montant_cents, itemName: p.libelle.slice(0, 250),
      ...(p.echeances.length > 1 ? { terms: p.echeances.slice(1).map((e) => ({ amount: e.montant_cents, date: e.date })) } : {}),
      backUrl: p.annulation, errorUrl: p.erreur, returnUrl: p.retour, containsDonation: false,
      payer: p.payeur, metadata: p.metadata,
    }),
  })
}

interface PaiementHA { id: number; amount: number; state: string; date?: string }
interface Commande { id: number; date?: string; payments?: PaiementHA[] }
interface IntentionDetail { id: number; metadata?: Record<string, string>; order?: Commande }

const ETATS_PAYES = new Set(['Authorized', 'Processed', 'Registered'])

/**
 * Vérifie AUPRÈS DE HELLOASSO (jamais d'après la notification reçue) les prélèvements réussis d'une intention,
 * puis enregistre chacun de façon atomique et idempotente (une ligne de paiement par échéance prélevée).
 * Retourne le statut final de l'intention lu en base.
 */
export async function verifierEtEnregistrer(db: SupabaseClient, checkoutIntentId: number, orderId?: number | null): Promise<string> {
  let commande: Commande | undefined
  if (orderId) commande = await appel<Commande>(db, `//orders/${orderId}`).catch(() => undefined)
  if (!commande) commande = (await appel<IntentionDetail>(db, `/checkout-intents/${checkoutIntentId}`)).order
  for (const p of (commande?.payments ?? []).filter((x) => ETATS_PAYES.has(x.state))) {
    const { error } = await db.rpc('enregistrer_paiement_helloasso', {
      p_checkout_intent_id: checkoutIntentId, p_order_id: commande!.id, p_payment_id: p.id,
      p_montant_cents: p.amount, p_date: p.date ?? commande!.date ?? new Date().toISOString(),
    })
    if (error) throw new Error(error.message)
  }
  const { data } = await db.from('paiements_en_ligne').select('statut').eq('checkout_intent_id', checkoutIntentId).single()
  return (data?.statut as string) ?? 'EN_ATTENTE'
}

export interface CommandeLibre {
  id: number; date?: string; formSlug?: string; formType?: string
  payer?: { firstName?: string; lastName?: string; email?: string }
  items?: { name?: string; customFields?: { name?: string; answer?: string }[] }[]
  payments?: PaiementHA[]
}

/**
 * Commande passée sur le lien HelloAsso FIXE (formulaire de paiement « madrassa ») : relue auprès de HelloAsso,
 * enregistrée « à rattacher » (idempotent par n° de commande) avec une famille suggérée d'après l'e-mail ou le nom.
 * Le secrétariat confirme ensuite la famille dans l'application.
 */
export async function enregistrerCommandeLibre(db: SupabaseClient, orderId: number, formSlug: string, secours?: CommandeLibre): Promise<string> {
  // 29/10 : l'API HelloAsso peut être bloquée depuis Supabase (pare-feu Cloudflare) -> commande lue dans la notification elle-même
  // (reçue sur l'adresse secrète du webhook). Enregistrée « à rattacher » : le secrétariat la confirme de toute façon.
  let c: CommandeLibre
  try { c = await appel<CommandeLibre>(db, `//orders/${orderId}`) }
  catch (e) { if (!secours) throw e; console.error('API HelloAsso injoignable : commande prise dans la notification', e); c = secours }
  if (c.formSlug && c.formSlug !== formSlug) return 'autre formulaire'
  const centimes = (c.payments ?? []).filter((x) => ETATS_PAYES.has(x.state)).reduce((a, x) => a + x.amount, 0)
  if (centimes <= 0) return 'non payé'
  const email = c.payer?.email?.trim().toLowerCase() || null
  const payeur = [c.payer?.firstName, c.payer?.lastName?.toUpperCase()].filter(Boolean).join(' ') || 'Payeur inconnu'
  const details = (c.items ?? []).flatMap((i) => (i.customFields ?? []).map((f) => `${f.name} : ${f.answer}`)).join(' · ') || null
  // Suggestion de famille, du plus sûr au moins sûr : téléphone donné dans le formulaire, enfant(s) nommé(s),
  // e-mail de la fiche, puis un seul foyer portant le nom du payeur
  const reponses = (c.items ?? []).flatMap((i) => (i.customFields ?? []).map((f) => f.answer ?? '')).join(' ')
  const sansAccents = (x: string) => x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  const chiffres = (x: string | null) => (x ?? '').replace(/\D/g, '').replace(/^33(?=\d{9}$)/, '0')
  const tels = (reponses.match(/(?:\+33|0)[\d .-]{8,14}\d/g) ?? []).map(chiffres).filter((x) => x.length === 10)
  let suggestion: string | null = null
  if (tels.length) {
    const { data } = await db.from('families').select('id, resp1_tel, resp2_tel')
    const ids = [...new Set((data ?? []).filter((f) => tels.includes(chiffres(f.resp1_tel)) || tels.includes(chiffres(f.resp2_tel))).map((f) => f.id))]
    if (ids.length === 1) suggestion = ids[0]!
  }
  if (!suggestion && reponses.trim()) {
    const texte = sansAccents(reponses)
    const { data } = await db.from('students').select('family_id, prenom, nom').eq('statut', 'ACTIF').not('family_id', 'is', null)
    const ids = [...new Set((data ?? []).filter((e) => texte.includes(sansAccents(e.prenom)) && texte.includes(sansAccents(e.nom))).map((e) => e.family_id))]
    if (ids.length === 1) suggestion = ids[0]!
  }
  if (!suggestion && email) {
    const { data } = await db.from('families').select('id').ilike('email_principal', email).limit(2)
    if (data?.length === 1) suggestion = data[0]!.id
  }
  if (!suggestion && c.payer?.lastName) {
    const { data } = await db.from('families').select('id').ilike('nom_famille', c.payer.lastName.trim()).limit(2)
    if (data?.length === 1) suggestion = data[0]!.id
  }
  const { error } = await db.from('paiements_helloasso_libres').upsert({
    order_id: c.id, form_slug: formSlug, montant: centimes / 100, date_paiement: c.date ?? new Date().toISOString(),
    payeur, email, details, family_suggeree: suggestion,
  }, { onConflict: 'order_id', ignoreDuplicates: true })
  if (error) throw new Error(error.message)
  return 'à rattacher'
}

/**
 * Inscription en ligne (formulaire HelloAsso dédié, 07/12/2026) : la commande est relue auprès de HelloAsso,
 * puis chaque participant devient une demande « nouvelle inscription » (rubrique « Nouvel élève »).
 * La fiche famille est créée automatiquement quand le secrétariat valide (inscription_helloasso / decider_inscription).
 * Champs reconnus (libellés HelloAsso, sans tenir compte des majuscules ni des accents) :
 *   enfant : « Prénom de l'enfant », « Nom de l'enfant » (à défaut : nom et prénom du participant),
 *            « Date de naissance » (JJ/MM/AAAA), « Sexe » ou « Genre » (Fille / Garçon) ;
 *   famille : « Téléphone », « Adresse » (à défaut : adresse du payeur) ; nom, prénom, e-mail = ceux du payeur ;
 *   cases : « J'ai lu la notice sur la protection des données » (obligatoire), « Partage des informations de santé » (facultatif).
 */
type ItemInscription = { name?: string; user?: { firstName?: string; lastName?: string }; customFields?: { name?: string; answer?: string }[] }
type CommandeInscription = Omit<CommandeLibre, 'items' | 'payer'> & {
  items?: ItemInscription[]
  payer?: { firstName?: string; lastName?: string; email?: string; address?: string; zipCode?: string; city?: string }
}
export async function enregistrerInscriptionEnLigne(db: SupabaseClient, orderId: number, formSlug: string, secours?: CommandeInscription): Promise<string> {
  let c: CommandeInscription
  try { c = await appel<CommandeInscription>(db, `//orders/${orderId}`) }
  catch (e) { if (!secours) throw e; console.error('API HelloAsso injoignable : inscription prise dans la notification', e); c = secours }
  if (c.formSlug && c.formSlug !== formSlug) return 'autre formulaire'
  const norm = (x?: string) => (x ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  const champ = (it: ItemInscription | undefined, re: RegExp) => it?.customFields?.find((f) => re.test(norm(f.name)))?.answer?.trim() || ''
  const tous = (re: RegExp) => (c.items ?? []).map((i) => champ(i, re)).find(Boolean) || ''
  const dateIso = (x: string) => { const m = x.match(/(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})/); return m ? `${m[3]}-${m[2]!.padStart(2, '0')}-${m[1]!.padStart(2, '0')}` : (/^\d{4}-\d{2}-\d{2}/.test(x) ? x.slice(0, 10) : '') }
  const oui = (x: string) => /^(oui|yes|true|1|x|accepte|j'accepte|coche)/.test(norm(x))
  const genre = (x: string) => (/fille|feminin|^f$/.test(norm(x)) ? 'F' : /garcon|masculin|^m$/.test(norm(x)) ? 'M' : '')
  const eleves = (c.items ?? []).map((i) => ({
    prenom: champ(i, /prenom.*enfant|enfant.*prenom/) || i.user?.firstName || '',
    nom: champ(i, /^nom.*enfant|enfant.*\bnom\b/) || i.user?.lastName || c.payer?.lastName || '',
    date_naissance: dateIso(champ(i, /naissance/)),
    genre: genre(champ(i, /sexe|genre/)),
  })).filter((e) => e.prenom && e.nom)
  if (!eleves.length) return 'aucun enfant'
  const famille = {
    nom_famille: c.payer?.lastName ?? eleves[0]!.nom, resp1_nom: c.payer?.lastName ?? '', resp1_prenom: c.payer?.firstName ?? '',
    resp1_tel: tous(/telephone|portable|mobile/), email: c.payer?.email ?? '',
    adresse_postale: tous(/adresse/) || [c.payer?.address, c.payer?.zipCode, c.payer?.city].filter(Boolean).join(' '),
    // Cases à cocher : notice (obligatoire dans le formulaire) et partage des informations de santé
    notice: String(oui(tous(/protection des donnees|donnees personnelles|rgpd|notice|confidentialite/))),
    sante: String(oui(tous(/sante/))),
  }
  const { data, error } = await db.rpc('inscription_helloasso', { p_ref: `HA-${c.id}`, p_famille: famille, p_eleves: eleves })
  if (error) throw new Error(error.message)
  return `${data} demande(s) d'inscription`
}
