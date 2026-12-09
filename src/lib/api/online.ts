import { supabase } from '../supabase'
import type { OnlinePayment, ReminderHistory, ReminderResult } from '../types'
import type { Api } from './contract'
import { ApiError, unwrap } from './client'

/** Appel d'une fonction Edge avec message d'erreur lisible. */
async function invoke<T>(fn: string, body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke(fn, { body })
  if (error) {
    const detail = await (error as { context?: Response }).context?.json?.().catch(() => null)
    throw new ApiError('validation', (detail as { error?: string } | null)?.error ?? error.message)
  }
  if ((data as { error?: string })?.error) throw new ApiError('validation', (data as { error: string }).error)
  return data as T
}

export const onlineApi: Pick<Api, 'sendReminders' | 'listReminderHistory' | 'startOnlinePayment' | 'verifyOnlinePayment' | 'listOnlinePayments' | 'deleteFamily'> = {
  async sendReminders(req) {
    return (await invoke<{ resultats: ReminderResult[] }>('envoyer-relances', { ...req })).resultats
  },
  async listReminderHistory() {
    return (await unwrap(supabase.from('relances').select('family_id, canal, statut, envoye_le').order('envoye_le', { ascending: false }).limit(1000))) as ReminderHistory[]
  },
  startOnlinePayment(familyId, demande, fournisseur = 'helloasso') {
    return invoke('helloasso-checkout', { action: 'creer', family_id: familyId, fournisseur, ...demande })
  },
  async verifyOnlinePayment(paiementId) {
    return (await invoke<{ statut: OnlinePayment['statut'] }>('helloasso-checkout', { action: 'verifier', paiement_id: paiementId })).statut
  },
  async listOnlinePayments(familyId) {
    return (await unwrap(supabase.from('paiements_en_ligne').select('id, family_id, montant_cents, statut, cree_le, payment_id, nb_echeances, echeances')
      .eq('family_id', familyId).order('cree_le', { ascending: false }).limit(20))) as OnlinePayment[]
  },
  async deleteFamily(familyId) {
    await unwrap(supabase.rpc('supprimer_famille', { p_family: familyId }))
  },
}
