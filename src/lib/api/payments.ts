import { supabase } from '../supabase'
import { toCents } from '../format'
import type { DemandeSuppressionVue, HistoriquePaiement, Payment, SuppressionEnCours, VirementAttendu, VirementPermanent } from '../types'
import type { Api } from './contract'
import { ApiError, unwrap } from './client'

/** Fonction Edge « suppression-paiement » avec message d'erreur lisible. */
async function suppression<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke('suppression-paiement', { body })
  if (error) {
    const detail = await (error as { context?: Response }).context?.json?.().catch(() => null)
    throw new ApiError('validation', (detail as { error?: string } | null)?.error ?? error.message)
  }
  if ((data as { error?: string })?.error) throw new ApiError('validation', (data as { error: string }).error)
  return data as T
}

export const toPayment = (r: Record<string, unknown>): Payment => {
  const { montant, ...rest } = r
  return { ...(rest as unknown as Omit<Payment, 'montant_cents'>), montant_cents: toCents(montant as number) }
}

const enCents = <T extends { montant: unknown }>({ montant, ...r }: T) => ({ ...r, montant_cents: toCents(montant as number) })

export const paymentsApi: Pick<Api, 'listPayments' | 'createPayment' | 'updatePayment' | 'validateOnlinePayment' | 'requestPaymentDeletion' | 'abandonPaymentDeletion'
  | 'listPendingDeletions' | 'listPaymentHistory' | 'viewDeletionRequest' | 'decideDeletionRequest'
  | 'listVirements' | 'saveVirement' | 'stopVirement' | 'listVirementsAttendus' | 'validerVirement'> = {
  async listPayments({ familyId, annee, limit }) {
    let q = supabase.from('payments').select('*').eq('annee_scolaire', annee).order('date_paiement', { ascending: false })
    if (familyId) q = q.eq('family_id', familyId)
    if (limit) q = q.limit(limit)
    return ((await unwrap(q)) as Record<string, unknown>[]).map(toPayment)
  },

  async createPayment({ montant_cents, ...input }) {
    const row = await unwrap(supabase.from('payments').insert({ ...input, montant: montant_cents / 100 }).select().single())
    return toPayment(row as unknown as Record<string, unknown>)
  },

  async updatePayment(paymentId, v, motif) {
    await unwrap(supabase.rpc('modifier_paiement', { p_id: paymentId, p_family: v.family_id, p_date: v.date_paiement,
      p_montant: v.montant_cents / 100, p_mode: v.mode_paiement, p_numero_cheque: v.numero_cheque ?? '',
      p_encaisse_par_nom: v.encaisse_par_nom, p_commentaire: v.commentaire ?? '', p_motif: motif }))
  },

  async validateOnlinePayment(paymentId) {
    await unwrap(supabase.rpc('valider_paiement_en_ligne', { p_payment: paymentId }))
  },

  async requestPaymentDeletion(paymentId, motif) {
    return (await suppression<{ envoyes: string[] }>({ action: 'demander', payment_id: paymentId, motif })).envoyes
  },

  async abandonPaymentDeletion(demandeId) {
    await unwrap(supabase.rpc('abandonner_suppression_paiement', { p_demande: demandeId }))
  },

  async listPendingDeletions() {
    const rows = await unwrap(supabase.from('suppressions_paiement')
      .select('id, payment_id, motif, demandeur_nom, cree_le, expire_le, validations:suppressions_paiement_validations(valideur_nom, decision)')
      .eq('statut', 'EN_ATTENTE').gt('expire_le', new Date().toISOString()))
    return rows as unknown as SuppressionEnCours[]
  },

  async listPaymentHistory(paymentId) {
    return (await unwrap(supabase.from('paiements_historique').select('id, payment_id, action, avant, apres, motif, acteur_nom, le')
      .eq('payment_id', paymentId).order('id'))) as HistoriquePaiement[]
  },

  viewDeletionRequest(jeton) { return suppression<DemandeSuppressionVue>({ action: 'voir', jeton }) },
  decideDeletionRequest(jeton, valide) { return suppression({ action: 'decider', jeton, valide }) },

  async listVirements(familyId) {
    const rows = (await unwrap(supabase.from('virements_permanents').select('*').eq('family_id', familyId).order('cree_le'))) as { montant: number }[]
    return rows.map(enCents) as unknown as VirementPermanent[]
  },

  async saveVirement({ id, montant_cents, ...input }) {
    const row = { ...input, montant: montant_cents / 100 }
    await unwrap(id ? supabase.from('virements_permanents').update(row).eq('id', id) : supabase.from('virements_permanents').insert(row))
  },

  async stopVirement(virementId) {
    await unwrap(supabase.from('virements_permanents').update({ actif: false, date_fin: new Date().toISOString().slice(0, 10) }).eq('id', virementId))
  },

  async listVirementsAttendus() {
    const rows = (await unwrap(supabase.rpc('virements_a_valider'))) as { montant: number }[]
    return rows.map(enCents) as unknown as VirementAttendu[]
  },

  async validerVirement(virementId, echeance, recu, montantCents, date) {
    return (await unwrap(supabase.rpc('valider_virement', { p_virement: virementId, p_echeance: echeance, p_recu: recu,
      p_montant: montantCents === undefined ? null : montantCents / 100, p_date: date ?? null }))) as { reference: string | null }
  },
}
