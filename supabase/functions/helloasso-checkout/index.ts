// Fonction Edge « helloasso-checkout » : paiement en ligne des familles, par HelloAsso OU par PayPal (09/12/2026).
//   { action: 'creer', family_id, fournisseur?: 'helloasso'|'paypal', mode: 'total'|'mensuel', montant_cents, nb_mois, date_suivante? }
//       → { redirectUrl, paiement_id, echeances }   (PayPal : paiement en une fois seulement)
//   { action: 'verifier', paiement_id }                            → { statut }  (au retour de HelloAsso, sans attendre le webhook)
// Sécurité : montant libre (29/10, plus de plafond) ; échéancier recalculé ICI (jamais celui du client) ;
// une famille ne peut payer que pour elle-même. Aucune donnée bancaire ne transite par nos serveurs.
import { appelant, cors, env, json, serviceClient } from '../_shared/commun.ts'
import { calculerEcheancier } from '../_shared/echeancier.ts'
import { creerIntention, verifierEtEnregistrer } from '../_shared/helloasso.ts'
import { creerCommande, verifierEtCapturer } from '../_shared/paypal.ts'

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  let moi: Awaited<ReturnType<typeof appelant>> = null
  let ligneId: string | null = null
  try {
    moi = await appelant(req)
    if (!moi) return json({ error: 'Non authentifié' }, 401)
    if (moi.impersonating) return json({ error: 'Lecture seule pendant le mode test.' }, 403)
    const db = serviceClient()
    const body = await req.json()

    if (body.action === 'verifier') {
      const { data: p } = await db.from('paiements_en_ligne').select('*').eq('id', body.paiement_id).maybeSingle()
      const autorise = p && (['admin', 'secretariat'].includes(moi.role) || p.family_id === moi.family_id)
      if (!autorise) return json({ error: 'Paiement introuvable' }, 404)
      if (p.statut === 'PAYE') return json({ statut: p.statut })
      if (p.fournisseur === 'PAYPAL') return json({ statut: p.paypal_order_id ? await verifierEtCapturer(db, p) : p.statut })
      if (!p.checkout_intent_id) return json({ statut: p.statut })
      return json({ statut: await verifierEtEnregistrer(db, p.checkout_intent_id, p.order_id) })
    }

    // --- Création d'une intention de paiement (une ou plusieurs échéances)
    const familyId = String(body.family_id ?? '')
    if (moi.role === 'famille' && familyId !== moi.family_id) return json({ error: 'Accès refusé' }, 403)
    if (!['famille', 'admin', 'secretariat'].includes(moi.role)) return json({ error: 'Accès refusé' }, 403)

    // Moyens de paiement proposés : choisis par l'administrateur (Administration → Structure)
    const paypal = body.fournisseur === 'paypal'
    const { data: reglages } = await db.from('parametres').select('paiement_helloasso, paiement_paypal, nom_etablissement').eq('id', 1).maybeSingle()
    if (paypal ? !reglages?.paiement_paypal : reglages?.paiement_helloasso === false) {
      return json({ error: `Le paiement ${paypal ? 'PayPal' : 'HelloAsso'} n'est pas activé par l'école.` }, 400)
    }
    if (paypal && Number(body.nb_mois ?? 1) > 1) return json({ error: 'Avec PayPal, le paiement se fait en une fois.' }, 400)

    const { data: solde } = await db.from('family_balance').select('*').eq('family_id', familyId).maybeSingle()
    if (!solde) return json({ error: 'Famille introuvable' }, 404)
    const resteCents = Math.round(Number(solde.solde) * 100)
    if (resteCents <= 0) return json({ error: 'Aucun montant à régler.' }, 400)
    let plan
    try {
      plan = calculerEcheancier({ mode: body.mode === 'mensuel' ? 'mensuel' : 'total', montant_cents: Number(body.montant_cents),
        nb_mois: Number(body.nb_mois ?? 1), date_suivante: body.date_suivante ? String(body.date_suivante) : undefined }, resteCents)
    } catch (e) { return json({ error: (e as Error).message }, 400) }
    const { total_cents: montant, echeances } = plan
    const nb = echeances.length

    const { data: ligne, error: e1 } = await db.from('paiements_en_ligne').insert({
      family_id: familyId, annee_scolaire: solde.annee_scolaire, montant_cents: montant, nb_echeances: nb, echeances, cree_par: moi.real_id,
      fournisseur: paypal ? 'PAYPAL' : 'HELLOASSO',
    }).select().single()
    if (e1) throw new Error(e1.message)
    ligneId = ligne.id

    const app = env('APP_URL').replace(/\/$/, '')
    if (paypal) {
      const commande = await creerCommande({
        paiementId: ligne.id, montantCents: montant, marque: reglages?.nom_etablissement ?? 'Madrassa',
        libelle: `Cotisation ${solde.annee_scolaire} - Famille ${solde.nom_famille}`,
        retour: `${app}/tuition?paiement=retour&id=${ligne.id}`,
        annulation: `${app}/tuition?paiement=annule&id=${ligne.id}`,
      })
      await db.from('paiements_en_ligne').update({ paypal_order_id: commande.id }).eq('id', ligne.id)
      return json({ redirectUrl: commande.redirectUrl, paiement_id: ligne.id, echeances })
    }
    const emailReel = solde.email_principal && !String(solde.email_principal).endsWith('.invalid') ? solde.email_principal : null
    const intention = await creerIntention(db, {
      montantCents: montant, echeances,
      libelle: `Cotisation ${solde.annee_scolaire} - Famille ${solde.nom_famille}${nb > 1 ? ` (${nb} fois)` : ''}`,
      retour: `${app}/tuition?paiement=retour&id=${ligne.id}`,
      annulation: `${app}/tuition?paiement=annule&id=${ligne.id}`,
      erreur: `${app}/tuition?paiement=erreur&id=${ligne.id}`,
      metadata: { paiement_id: ligne.id, family_id: familyId, annee_scolaire: solde.annee_scolaire },
      payeur: emailReel ? { firstName: solde.resp1_prenom, lastName: solde.resp1_nom, email: emailReel } : undefined,
    })
    await db.from('paiements_en_ligne').update({ checkout_intent_id: intention.id }).eq('id', ligne.id)
    return json({ redirectUrl: intention.redirectUrl, paiement_id: ligne.id, echeances })
  } catch (e) {
    console.error(e)
    // Intention non créée chez HelloAsso : la ligne ne restera pas « en attente » indéfiniment
    if (ligneId) await serviceClient().from('paiements_en_ligne').update({ statut: 'ECHEC' }).eq('id', ligneId).then(() => {}, () => {})
    // Admin / secrétariat : cause exacte (réponse HelloAsso) pour pouvoir corriger ; familles : message neutre
    const detail = moi && ['admin', 'secretariat'].includes(moi.role) ? ` (${(e as Error).message})` : ''
    return json({ error: `Paiement en ligne indisponible pour le moment.${detail}` }, 500)
  }
})
