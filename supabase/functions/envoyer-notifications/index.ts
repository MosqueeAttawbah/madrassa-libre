// Fonction Edge « envoyer-notifications » : vide la file `notifications` vers Firebase Cloud Messaging (gratuit).
// Déclenchement : Database Webhook Supabase sur INSERT de la table `notifications`
// (en-tête x-cle = NOTIFICATIONS_SECRET), et/ou tâche planifiée toutes les minutes en filet de sécurité.
// Déploiement : supabase functions deploy envoyer-notifications --no-verify-jwt
// Secrets : FCM_SERVICE_ACCOUNT (JSON du compte de service Firebase, sur une ligne), NOTIFICATIONS_SECRET
import nodemailer from 'npm:nodemailer@6'
import { egalConstant, env, json, nomStructure, serviceClient } from '../_shared/commun.ts'

/** E-mail en plus de la notification (rappels accueil / do'as) : SMTP_* déjà configurés pour les autres envois. */
async function envoyerEmail(db: ReturnType<typeof serviceClient>, profileId: string, titre: string, corps: string): Promise<boolean> {
  if (!['SMTP_HOST', 'SMTP_USER', 'SMTP_PASS'].every((k) => Deno.env.get(k))) return false
  const { data: mail } = await db.rpc('email_personnel', { p: profileId })
  if (!mail) return false
  const port = Number(Deno.env.get('SMTP_PORT') ?? '465')
  const t = nodemailer.createTransport({ host: env('SMTP_HOST'), port, secure: port === 465, auth: { user: env('SMTP_USER'), pass: env('SMTP_PASS') } })
  try {
    const nom = await nomStructure(db)
    await t.sendMail({ from: Deno.env.get('SMTP_FROM') ?? env('SMTP_USER'), to: mail as string, subject: `${nom} : ${titre}`, text: `${corps}

— ${nom}` })
    return true
  } catch (e) { console.error('e-mail', (e as Error).message); return false }
}

interface CompteService { client_email: string; private_key: string; project_id: string }

const b64url = (b: ArrayBuffer | Uint8Array | string) => {
  const bytes = typeof b === 'string' ? new TextEncoder().encode(b) : new Uint8Array(b as ArrayBuffer)
  let s = ''
  for (const x of bytes) s += String.fromCharCode(x)
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

let cache: { jeton: string; expire: number } | null = null

/** Jeton OAuth2 Google (JWT RS256 signé avec la clé du compte de service, via WebCrypto). */
async function jetonGoogle(cs: CompteService): Promise<string> {
  if (cache && cache.expire - Date.now() > 60_000) return cache.jeton
  const pem = cs.private_key.replace(/-----[^-]+-----/g, '').replace(/\s/g, '')
  const cle = await crypto.subtle.importKey('pkcs8', Uint8Array.from(atob(pem), (c) => c.charCodeAt(0)),
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign'])
  const maintenant = Math.floor(Date.now() / 1000)
  const entete = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))
  const corps = b64url(JSON.stringify({
    iss: cs.client_email, scope: 'https://www.googleapis.com/auth/firebase.messaging',
    aud: 'https://oauth2.googleapis.com/token', iat: maintenant, exp: maintenant + 3600,
  }))
  const signature = b64url(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', cle, new TextEncoder().encode(`${entete}.${corps}`)))
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${entete}.${corps}.${signature}` }),
  })
  if (!r.ok) throw new Error(`OAuth Google : ${r.status} ${await r.text()}`)
  const t = await r.json() as { access_token: string; expires_in: number }
  cache = { jeton: t.access_token, expire: Date.now() + t.expires_in * 1000 }
  return t.access_token
}

Deno.serve(async (req) => {
  if (!egalConstant(req.headers.get('x-cle') ?? '', env('NOTIFICATIONS_SECRET'))) return json({ error: 'Non autorisé' }, 401)
  const cs = JSON.parse(env('FCM_SERVICE_ACCOUNT')) as CompteService
  const db = serviceClient()

  const { data: file } = await db.from('notifications').select('id, profile_id, titre, corps, lien, par_email, sans_push')
    .eq('statut', 'A_ENVOYER').order('cree_le').limit(200)
  let envoyees = 0
  for (const n of file ?? []) {
    const mailOk = n.par_email ? await envoyerEmail(db, n.profile_id, n.titre, n.corps) : false
    // sans_push : e-mail seulement (suggestions bug / amélioration, affichées aussi sur la Vue d'ensemble)
    const { data: appareils } = n.sans_push ? { data: [] } : await db.from('appareils').select('id, token').eq('profile_id', n.profile_id)
    if (!appareils?.length) {
      await db.from('notifications').update(mailOk ? { statut: 'ENVOYEE', envoyee_le: new Date().toISOString(), erreur: 'e-mail seulement' } : { statut: 'SANS_APPAREIL' }).eq('id', n.id)
      if (mailOk) envoyees++
      continue
    }
    let ok = mailOk, erreur = ''
    for (const a of appareils) {
      const r = await fetch(`https://fcm.googleapis.com/v1/projects/${cs.project_id}/messages:send`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${await jetonGoogle(cs)}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: {
          token: a.token, notification: { title: n.titre, body: n.corps }, data: { lien: n.lien ?? '/' },
          android: { priority: 'high', notification: { channel_id: 'madrassa' } },
        } }),
      })
      if (r.ok) { ok = true; continue }
      const texte = await r.text()
      erreur = `${r.status} ${texte.slice(0, 200)}`
      // Jeton périmé (application désinstallée…) ou invalide : on l'oublie
      if (r.status === 404 || texte.includes('UNREGISTERED') || (r.status === 400 && texte.includes('registration token'))) {
        await db.from('appareils').delete().eq('id', a.id)
      }
    }
    await db.from('notifications').update(ok ? { statut: 'ENVOYEE', envoyee_le: new Date().toISOString() } : { statut: 'ECHEC', erreur }).eq('id', n.id)
    if (ok) envoyees++
  }
  return json({ traitees: file?.length ?? 0, envoyees })
})
