import useSWR, { useSWRConfig } from 'swr'
import { api } from '../api'
import type { NouvelEleve } from '../types'
import { useParametres, useScope } from './session'

/** Année suivante d'une année scolaire « 2026-2027 » → « 2027-2028 ». */
export const anneeSuivante = (a: string) => { const d = Number(a.slice(0, 4)) + 1; return `${d}-${d + 1}` }

/** Campagne en cours : celle de l'année suivante (ouverte ou non), si elle existe. */
export function useCampagne() {
  const { data: p } = useParametres()
  const cible = p ? anneeSuivante(p.annee_courante) : null
  const swr = useSWR(['campagnes', useScope()], () => api.listCampaigns())
  const campagne = swr.data?.find((c) => c.annee_cible === cible && !c.basculee_le) ?? null
  return { ...swr, cible, campagne }
}

export function useInscriptions(annee: string | null) {
  const scope = useScope()
  return useSWR(annee ? ['inscriptions', annee, scope] : null, () => api.listInscriptions(annee!))
}

export function useFamillesPourInscription(actif: boolean) {
  const scope = useScope()
  return useSWR(actif ? ['familles-inscription', scope] : null, () => api.listFamiliesForInscription())
}

/** Validation de la notice RGPD par une famille (preuve horodatée, version en vigueur). */
export function useNotice(familyId: string | null) {
  return useSWR(familyId ? ['notice', familyId] : null, () => api.getNotice(familyId!))
}

/** Actions : chaque action recharge campagne et demandes. */
export function useInscriptionActions() {
  const { mutate } = useSWRConfig()
  const recharger = () => mutate((k) => Array.isArray(k) && ['campagnes', 'inscriptions', 'notifications', 'notice'].includes(k[0] as string))
  const apres = async <T,>(p: Promise<T>) => { const r = await p; await recharger(); return r }
  return {
    ouvrir: (annee: string | null, date: string | null, ouverte: boolean) => apres(api.openCampaign(annee, date, ouverte)),
    dateLimite: (annee: string, date: string | null) => apres(api.setCampaignDeadline(annee, date)),
    demander: (annee: string, familyId: string, studentId: string | null, reinscrire: boolean, enfant?: NouvelEleve | null, commentaire?: string | null) =>
      apres(api.requestInscription(annee, familyId, studentId, reinscrire, enfant, commentaire)),
    decider: (id: string, valider: boolean, commentaire?: string | null) => apres(api.decideInscription(id, valider, commentaire)),
    accepterNotice: (familyId: string, sante: boolean) => apres(api.acceptNotice(familyId, sante)),
    affecter: (id: string, classId: string | null) => apres(api.assignInscription(id, classId)),
    basculer: async (annee: string) => { const r = await api.switchSchoolYear(annee); await mutate(() => true); return r },
  }
}
