// Edge Function « envoyer-identifiants » — appelée SANS être connecté, depuis l'écran de connexion.
//   { email } → si l'adresse est celle d'une famille (fiche d'inscription) ayant un compte, un nouveau mot de
//   passe provisoire est créé et envoyé à CETTE adresse avec l'identifiant. La réponse ne dit jamais si
//   l'adresse est connue (pas de fuite d'information) ; 3 envois maximum par adresse et par jour.
// Envoi par SMTP (ex. Gmail de l'association + mot de passe d'application) : secrets SMTP_HOST, SMTP_PORT (465),
// SMTP_USER, SMTP_PASS, SMTP_FROM. Sans eux, la fonction répond { indisponible: true } et l'application
// propose d'envoyer une demande d'accès au secrétariat.
// Déploiement : supabase functions deploy envoyer-identifiants --no-verify-jwt
import nodemailer from 'npm:nodemailer@6'
import { appUrl, cors, env, json, nomStructure, serviceClient } from '../_shared/commun.ts'

const DOMAINE_TECHNIQUE = 'madrassa.invalid'
const ALPHABET = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789'
const motDePasse = () => Array.from(crypto.getRandomValues(new Uint32Array(10)), (b) => ALPHABET[b % ALPHABET.length]).join('')
const identifiantAffiche = (email: string) => (email.endsWith(`@${DOMAINE_TECHNIQUE}`) ? email.split('@')[0]!.toUpperCase() : email)
const echapper = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'Méthode non autorisée' }, 405)
  const reponse = { ok: true }   // toujours la même réponse, que l'adresse soit connue ou non

  const smtp = ['SMTP_HOST', 'SMTP_USER', 'SMTP_PASS'].every((k) => Deno.env.get(k))
  if (!smtp) return json({ ok: false, indisponible: true })

  let email = ''
  try { email = String((await req.json()).email ?? '').trim().toLowerCase() } catch { /* corps invalide */ }
  // % et \ refusés, _ neutralisé plus bas : jokers de ilike (« a%@gmail.com » aurait visé toutes les familles
  // en a…@gmail.com et réinitialisé leurs mots de passe — corrigé le 13/11)
  if (!/^[^@\s%\\]+@[^@\s%\\]+\.[^@\s%\\]+$/.test(email) || email.length > 160 || email.endsWith(`@${DOMAINE_TECHNIQUE}`)) {
    return json({ error: 'Adresse e-mail invalide.' }, 400)
  }

  const db = serviceClient()
  const depuis = new Date(Date.now() - 24 * 3600 * 1000).toISOString()
  const { count: parAdresse } = await db.from('envois_identifiants').select('*', { count: 'exact', head: true }).eq('email', email).gte('cree_le', depuis)
  const { count: total } = await db.from('envois_identifiants').select('*', { count: 'exact', head: true })
    .gte('cree_le', new Date(Date.now() - 3600 * 1000).toISOString())
  if ((parAdresse ?? 0) >= 3 || (total ?? 0) >= 60) return json({ error: 'Trop de demandes : réessayez demain ou contactez le secrétariat.' }, 429)

  // Familles dont l'adresse de la fiche d'inscription correspond, et leur(s) compte(s) actif(s)
  const { data: familles } = await db.from('families').select('id, nom_famille').ilike('email_principal', email.replace(/[\\%_]/g, '\\$&'))   // jokers échappés : égalité stricte (casse ignorée)
  const ids = (familles ?? []).map((f) => f.id)
  const { data: comptes } = ids.length
    ? await db.from('profiles').select('id, email, prenom, nom, family_id').eq('role', 'famille').eq('actif', true).in('family_id', ids)
    : { data: [] }
  // Ou un compte famille dont l'identifiant est directement cette adresse
  const { data: direct } = await db.from('profiles').select('id, email, prenom, nom, family_id').eq('role', 'famille').eq('actif', true).eq('email', email)
  const tous = [...new Map([...(comptes ?? []), ...(direct ?? [])].map((c) => [c.id, c])).values()]

  await db.from('envois_identifiants').insert({ email, envoye: tous.length > 0 })
  if (!tous.length) return json(reponse)

  // Le mot de passe n'est changé qu'APRÈS l'envoi réussi de l'e-mail (sinon la famille garderait l'ancien)
  const lignes = tous.map((c) => ({ id: c.id, identifiant: identifiantAffiche(c.email), mdp: motDePasse(),
    famille: (familles ?? []).find((f) => f.id === c.family_id)?.nom_famille ?? c.nom }))

  const lienAppli = appUrl()
  const nom = await nomStructure(db)
  const texte = [
    'Assalamou alaykoum,',
    '',
    `Voici vos identifiants pour l'application ${nom} :`,
    ...lignes.flatMap((l) => ['', `Famille ${l.famille}`, `Identifiant : ${l.identifiant}`, `Mot de passe : ${l.mdp}`]),
    '',
    `Application : ${lienAppli}`,
    'Sur Android, vous pouvez aussi installer l\'application depuis ce site.',
    '',
    'Si vous n\'êtes pas à l\'origine de cette demande, ce message remplace simplement votre ancien mot de passe.',
    '',
    'Barak Allahou fikoum.',
    `— ${nom}`,
  ].join('\n')
  const html = `<p>Assalamou alaykoum,</p><p>Voici vos identifiants pour l'application ${echapper(nom)} :</p>${lignes.map((l) =>
    `<p><b>Famille ${echapper(l.famille)}</b><br>Identifiant : <b>${echapper(l.identifiant)}</b><br>Mot de passe : <b style="font-family:monospace;font-size:16px">${echapper(l.mdp)}</b></p>`).join('')
  }<p><a href="${lienAppli}">Ouvrir l'application</a></p><p style="color:#666">Si vous n'êtes pas à l'origine de cette demande, ce message remplace simplement votre ancien mot de passe.</p><p>Barak Allahou fikoum.<br>— ${echapper(nom)}</p>`

  try {
    const port = Number(Deno.env.get('SMTP_PORT') ?? '465')
    const transport = nodemailer.createTransport({ host: env('SMTP_HOST'), port, secure: port === 465, auth: { user: env('SMTP_USER'), pass: env('SMTP_PASS') } })
    await transport.sendMail({ from: Deno.env.get('SMTP_FROM') ?? env('SMTP_USER'), to: email, subject: `Vos identifiants — ${nom}`, text: texte, html })
  } catch (e) {
    console.error('envoi e-mail', (e as Error).message)
    return json({ ok: false, indisponible: true })
  }
  for (const l of lignes) {
    const { error } = await db.auth.admin.updateUserById(l.id, { password: l.mdp })
    if (error) console.error('mot de passe', l.id, error.message)
    await db.from('audit_log').insert({ acteur_id: null, action: 'IDENTIFIANTS_ENVOYES_PAR_EMAIL', cible: 'profiles', cible_id: l.id, details: { email } })
  }
  return json(reponse)
})
