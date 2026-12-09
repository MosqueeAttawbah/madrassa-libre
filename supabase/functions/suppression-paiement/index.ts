// Edge Function « suppression-paiement » — suppression d'un paiement sous double validation par e-mail.
//   { action: 'demander', payment_id, motif }   (connecté : admin ou secrétariat, hors mode test)
//       → crée la demande et envoie à CHAQUE membre du secrétariat un lien personnel de validation.
//   { action: 'voir', jeton }                    (sans connexion : le lien reçu par e-mail fait foi)
//   { action: 'decider', jeton, valide }         → validation ou refus ; à 2 validations le paiement est supprimé
//       (marqué annulé, jamais effacé) ; un refus clôt la demande.
// Les jetons ne sont stockés que hachés ; la page de validation de l'appli exige un clic (pas d'action sur simple ouverture
// du lien, que les antivirus de messagerie ouvrent parfois tout seuls).
// Secrets : SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_FROM, APP_URL.
// Déploiement : supabase functions deploy suppression-paiement --no-verify-jwt
import nodemailer from 'npm:nodemailer@6'
import { appelant, appUrl, cors, env, json, nomStructure, serviceClient } from '../_shared/commun.ts'

const echapper = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)
const euros = (n: number) => `${Number(n).toFixed(2).replace('.', ',')} €`
const date = (s: string) => new Date(s).toLocaleDateString('fr-FR', { timeZone: 'Europe/Paris' })

function transport() {
  const port = Number(Deno.env.get('SMTP_PORT') ?? '465')
  return nodemailer.createTransport({ host: env('SMTP_HOST'), port, secure: port === 465, auth: { user: env('SMTP_USER'), pass: env('SMTP_PASS') } })
}
const expediteur = () => Deno.env.get('SMTP_FROM') ?? env('SMTP_USER')

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'Méthode non autorisée' }, 405)
  let body: Record<string, unknown> = {}
  try { body = await req.json() } catch { return json({ error: 'Requête invalide' }, 400) }
  const db = serviceClient()
  const lienAppli = appUrl()
  const nom = await nomStructure(db)

  if (body.action === 'demander') {
    const moi = await appelant(req)
    if (!moi || !['admin', 'secretariat'].includes(moi.real_role) || moi.impersonating) {
      return json({ error: 'Réservé à l\'administrateur et au secrétariat (hors mode test).' }, 403)
    }
    if (!['SMTP_HOST', 'SMTP_USER', 'SMTP_PASS'].every((k) => Deno.env.get(k))) return json({ error: 'Envoi d\'e-mails non configuré.' }, 503)
    const motif = String(body.motif ?? '').trim().slice(0, 500)
    const { data: liens, error } = await db.rpc('creer_demande_suppression', { p_payment: String(body.payment_id ?? ''), p_motif: motif, p_demandeur: moi.real_id })
    if (error) return json({ error: error.message }, 400)
    const rows = liens as { valideur_nom: string; email: string; jeton: string; demande_id: string }[]
    const demande = rows[0]!.demande_id
    const { data: d } = await db.rpc('voir_demande_suppression', { p_jeton: rows[0]!.jeton })
    const info = d as Record<string, unknown>
    const demandeur = `${moi.prenom ?? ''} ${moi.nom}`.trim()
    const resume = `Famille ${info.famille}${info.code_famille ? ` (${info.code_famille})` : ''} — ${euros(info.montant as number)} du ${date(info.date_paiement as string)}, reçu n° ${info.reference_recu}, reçu par ${info.encaisse_par_nom}`
    try {
      const t = transport()
      for (const r of rows) {
        const lien = `${lienAppli}/valider-suppression?t=${r.jeton}`
        await t.sendMail({
          from: expediteur(), to: r.email, subject: `Validation demandée : suppression du paiement ${info.reference_recu}`,
          text: [`Assalamou alaykoum ${r.valideur_nom},`, '', `${demandeur} demande la suppression de ce paiement :`, resume, `Motif : ${motif}`, '',
            'La suppression n\'aura lieu qu\'après la validation de 2 membres du secrétariat (le paiement reste visible, marqué supprimé, dans l\'historique).',
            `Pour valider ou refuser : ${lien}`, '', 'Ce lien est personnel et valable 7 jours.', `— ${nom}`].join('\n'),
          html: `<p>Assalamou alaykoum ${echapper(r.valideur_nom)},</p><p><b>${echapper(demandeur)}</b> demande la suppression de ce paiement :</p>
            <p style="padding:12px;background:#f4f1ea;border-radius:8px">${echapper(resume)}<br>Motif : <b>${echapper(motif)}</b></p>
            <p>La suppression n'aura lieu qu'après la validation de <b>2 membres du secrétariat</b>. Le paiement reste visible, marqué supprimé, dans l'historique.</p>
            <p><a href="${lien}" style="display:inline-block;padding:12px 18px;background:#0f6e56;color:#fff;border-radius:10px;text-decoration:none;font-weight:bold">Valider ou refuser</a></p>
            <p style="color:#666">Ce lien est personnel et valable 7 jours.</p><p>— ${echapper(nom)}</p>`,
        })
      }
    } catch (e) {
      console.error('envoi e-mail', (e as Error).message)
      await db.from('suppressions_paiement').update({ statut: 'ABANDONNEE', cloturee_le: new Date().toISOString() }).eq('id', demande)
      return json({ error: 'Les e-mails de validation n\'ont pas pu être envoyés : demande annulée, réessayez.' }, 502)
    }
    return json({ ok: true, demande, envoyes: rows.map((r) => r.valideur_nom) })
  }

  const jeton = String(body.jeton ?? '')
  if (!/^[0-9a-f]{64}$/.test(jeton)) return json({ error: 'Lien invalide.' }, 400)

  if (body.action === 'voir') {
    const { data, error } = await db.rpc('voir_demande_suppression', { p_jeton: jeton })
    if (error || !data) return json({ error: 'Lien invalide ou expiré.' }, 404)
    const { demandeur_id: _, ...visible } = data as Record<string, unknown>
    return json(visible)
  }

  if (body.action === 'decider') {
    const { data, error } = await db.rpc('decider_suppression_paiement', { p_jeton: jeton, p_valide: body.valide === true })
    if (error) return json({ error: error.message }, 400)
    const r = data as { statut: string }
    // Le demandeur est prévenu quand la demande aboutit ou est refusée
    if (['VALIDEE', 'REFUSEE'].includes(r.statut)) {
      try {
        const { data: d } = await db.rpc('voir_demande_suppression', { p_jeton: jeton })
        const info = d as Record<string, unknown>
        const { data: mail } = info.demandeur_id ? await db.rpc('email_personnel', { p: info.demandeur_id }) : { data: null }
        if (mail) {
          await transport().sendMail({ from: expediteur(), to: mail as string,
            subject: `Paiement ${info.reference_recu} : suppression ${r.statut === 'VALIDEE' ? 'validée' : 'refusée'}`,
            text: `La suppression du paiement ${info.reference_recu} (famille ${info.famille}, ${euros(info.montant as number)}) a été ${r.statut === 'VALIDEE' ? 'validée par 2 membres du secrétariat : il est maintenant marqué supprimé' : 'refusée : le paiement est conservé'}.\n\n— ${nom}` })
        }
      } catch (e) { console.error('avis demandeur', (e as Error).message) }
    }
    return json(r)
  }
  return json({ error: 'Action inconnue' }, 400)
})
