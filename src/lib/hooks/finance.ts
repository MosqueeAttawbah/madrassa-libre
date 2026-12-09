import useSWR, { useSWRConfig } from 'swr'
import { api } from '../api'
import type { FamilyBalance, Payment, PaymentInput, PaymentUpdate, VirementInput } from '../types'
import { useParametres, useScope } from './session'

export function useFamilyBalances() {
  return useSWR(['balances', useScope()], () => api.listFamilyBalances())
}

export function useStudentsLite() {
  return useSWR(['students-lite', useScope()], () => api.listStudentsLite())
}

export function useFamily(familyId: string | null) {
  return useSWR(familyId ? ['family', familyId] : null, () => api.getFamily(familyId!))
}

export function useFamilyStudents(familyId: string | null) {
  return useSWR(familyId ? ['family-students', familyId] : null, () => api.getFamilyStudents(familyId!))
}

export function usePayments(familyId?: string | null, limit?: number) {
  const { data: p } = useParametres()
  return useSWR(p && familyId !== null ? ['payments', familyId ?? 'all', p.annee_courante, limit ?? 0] : null,
    () => api.listPayments({ familyId: familyId ?? undefined, annee: p!.annee_courante, limit }))
}

const isKey = (name: string) => (k: unknown) => Array.isArray(k) && k[0] === name

/** Encaissement : le solde de la famille est mis à jour IMMÉDIATEMENT dans le cache (critère d'acceptation). */
/** Validation d'un paiement en ligne (HelloAsso, PayPal) par l'administrateur ou le secrétariat. */
export function useValidateOnlinePayment() {
  const { mutate } = useSWRConfig()
  return async (paymentId: string) => {
    await api.validateOnlinePayment(paymentId)
    await mutate(isKey('payments'))
  }
}

export function useCreatePayment() {
  const { mutate } = useSWRConfig()
  const scope = useScope()
  return async (input: PaymentInput): Promise<Payment> => {
    const payment = await api.createPayment(input)
    await mutate(['balances', scope], (rows: FamilyBalance[] = []) => rows.map((b) => b.family_id === input.family_id
      ? { ...b, total_regle_cents: b.total_regle_cents + input.montant_cents, solde_cents: b.solde_cents - input.montant_cents,
          dernier_paiement: payment.date_paiement }
      : b), { revalidate: true })
    void mutate(isKey('payments'))
    return payment
  }
}

export function useVirements(familyId: string) {
  return useSWR(['virements', familyId], () => api.listVirements(familyId))
}

export function useVirementsAttendus(enabled = true) {
  const scope = useScope()
  return useSWR(enabled ? ['virements-attendus', scope] : null, () => api.listVirementsAttendus())
}

/** Virements mensuels : enregistrement, arrêt, validation (reçu → paiement ; soldes et listes rechargés). */
export function useVirementActions() {
  const { mutate } = useSWRConfig()
  const recharger = () => mutate((k) => Array.isArray(k) && ['virements', 'virements-attendus', 'payments', 'balances'].includes(k[0] as string))
  return {
    save: async (input: VirementInput) => { await api.saveVirement(input); await recharger() },
    stop: async (id: string) => { await api.stopVirement(id); await recharger() },
    valider: async (id: string, echeance: string, recu: boolean, montantCents?: number, date?: string) => {
      const r = await api.validerVirement(id, echeance, recu, montantCents, date); await recharger(); return r
    },
  }
}

/** Modification / suppression (double validation) d'un paiement. */
export function usePaymentManagement() {
  const { mutate } = useSWRConfig()
  const recharger = () => { void mutate((k) => Array.isArray(k) && ['payments', 'balances', 'suppressions', 'historique-paiement'].includes(k[0] as string)) }
  return {
    update: async (id: string, input: PaymentUpdate, motif: string) => { await api.updatePayment(id, input, motif); recharger() },
    requestDeletion: async (id: string, motif: string) => { const r = await api.requestPaymentDeletion(id, motif); recharger(); return r },
    abandonDeletion: async (demandeId: string) => { await api.abandonPaymentDeletion(demandeId); recharger() },
  }
}

export function usePendingDeletions(actif = true) {
  return useSWR(actif ? ['suppressions'] : null, () => api.listPendingDeletions())
}

export function usePaymentHistory(paymentId: string | null) {
  return useSWR(paymentId ? ['historique-paiement', paymentId] : null, () => api.listPaymentHistory(paymentId!))
}
