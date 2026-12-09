// Fonction Edge « envoyer-relances » : relances groupées par SMS et/ou e-mail via Brevo.
//   { family_ids: string[], canaux: ('SMS'|'EMAIL')[], modele: string, sujet?: string, apercu?: boolean }
// Les montants insérés dans le message sont recalculés ICI à partir de la base (jamais ceux du client).
// Secrets : BREVO_API_KEY, BREVO_EXPEDITEUR_EMAIL (adresse d'un domaine vérifié chez Brevo), BREVO_SMS_EXPEDITEUR (≤ 11 caractères, ex. MADRASSA)
import { appelant, centimes, cors, env, euros, json, serviceClient } from '../_shared/commun.ts'

type Canal = 'SMS' | 'EMAIL'
const MAX_FAMILLES = 300

function telInternational(tel: string): string | null {
  let d = tel.replace(/[^\d+]/g, '')
  if (d.startsWith('+')) d = d.slice(1)
  else if (d.startsWith('00')) d = d.slice(2)
  else if (d.startsWith('0')) d = `33${d.slice(1)}`
  return d.length >= 10 ? d : null
}

function remplir(modele: string, v: Record<string, string>): string {
  return modele.replace(/\{(\w+)\}/g, (m, k: string) => v[k] ?? m)
}

async function brevo(chemin: string, corps: unknown): Promise<string> {
  const r = await fetch(`https://api.brevo.com/v3${chemin}`, {
    method: 'POST',
    headers: { 'api-key': env('BREVO_API_KEY'), 'Content-Type': 'application/json', accept: 'application/json' },
    body: JSON.stringify(corps),
  })
  const texte = await r.text()
  if (!r.ok) throw new Error(`Brevo ${r.status} : ${texte.slice(0, 200)}`)
  const data = texte ? JSON.parse(texte) : {}
  return String(data.messageId ?? data.reference ?? '')
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  const moi = await appelant(req)
  if (!moi || !['admin', 'secretariat'].includes(moi.role)) return json({ error: 'Accès refusé' }, 403)
  if (moi.impersonating) return json({ error: 'Lecture seule pendant le mode test.' }, 403)

  const body = await req.json()
  const ids: string[] = Array.isArray(body.family_ids) ? body.family_ids.map(String) : []
  const canaux = (Array.isArray(body.canaux) ? body.canaux : []).filter((c: string): c is Canal => c === 'SMS' || c === 'EMAIL')
  const modele = String(body.modele ?? '').slice(0, 1200)
  const sujet = String(body.sujet ?? 'Rappel de cotisation').slice(0, 150)
  if (!ids.length || ids.length > MAX_FAMILLES) return json({ error: `Sélectionnez entre 1 et ${MAX_FAMILLES} familles.` }, 400)
  if (!canaux.length) return json({ error: 'Choisissez SMS et/ou e-mail.' }, 400)
  if (modele.trim().length < 10) return json({ error: 'Message trop court.' }, 400)

  const db = serviceClient()
  const [{ data: soldes }, { data: param }] = await Promise.all([
    db.from('family_balance').select('*').in('family_id', ids),
    db.from('parametres').select('nom_etablissement').eq('id', 1).single(),
  ])

  const resultats: { family_id: string; canal: Canal; ok: boolean; destinataire: string | null; message?: string; erreur?: string }[] = []
  for (const f of soldes ?? []) {
    const solde = centimes(f.solde)
    if (solde <= 0) continue   // déjà à jour : jamais de relance
    const texte = remplir(modele, {
      prenom: f.resp1_prenom ?? '', famille: f.nom_famille, solde: euros(solde), du: euros(centimes(f.total_du)),
      regle: euros(centimes(f.total_regle)), annee: f.annee_scolaire, etablissement: param?.nom_etablissement ?? '',
    })
    for (const canal of canaux) {
      const email = f.email_principal && !String(f.email_principal).endsWith('.invalid') ? String(f.email_principal) : null
      const dest = canal === 'SMS' ? telInternational(f.resp1_tel ?? '') : email
      if (!dest) {
        // Pas d'e-mail connu : canal non applicable (ce n'est pas un échec). Téléphone invalide : vrai échec à corriger.
        if (canal === 'SMS') resultats.push({ family_id: f.family_id, canal, ok: false, destinataire: null, erreur: 'Téléphone invalide' })
        continue
      }
      if (body.apercu) { resultats.push({ family_id: f.family_id, canal, ok: true, destinataire: dest, message: texte }); continue }
      try {
        const id = canal === 'SMS'
          // Espaces insécables → espaces : sinon le SMS bascule en Unicode (70 caractères au lieu de 160)
          ? await brevo('/transactionalSMS/sms', { sender: env('BREVO_SMS_EXPEDITEUR'), recipient: dest, content: texte.replace(/[\u202f\u00a0]/g, ' '), type: 'transactional', unicodeEnabled: true })
          : await brevo('/smtp/email', {
              sender: { email: env('BREVO_EXPEDITEUR_EMAIL'), name: param?.nom_etablissement ?? 'Madrassa' },
              to: [{ email: dest, name: `${f.resp1_prenom ?? ''} ${f.resp1_nom ?? ''}`.trim() }], subject: sujet, textContent: texte,
            })
        await db.from('relances').insert({ family_id: f.family_id, canal, destinataire: dest, message: texte, solde_cents: solde, statut: 'ENVOYE', fournisseur_id: id, envoye_par: moi.real_id })
        resultats.push({ family_id: f.family_id, canal, ok: true, destinataire: dest })
      } catch (e) {
        const erreur = (e as Error).message
        await db.from('relances').insert({ family_id: f.family_id, canal, destinataire: dest, message: texte, solde_cents: solde, statut: 'ECHEC', erreur, envoye_par: moi.real_id })
        resultats.push({ family_id: f.family_id, canal, ok: false, destinataire: dest, erreur })
      }
    }
  }
  if (!body.apercu) {
    await db.from('audit_log').insert({ acteur_id: moi.real_id, action: 'RELANCES_GROUPEES', details: {
      familles: ids.length, canaux, envoyes: resultats.filter((r) => r.ok).length, echecs: resultats.filter((r) => !r.ok).length } })
  }
  return json({ resultats })
})
