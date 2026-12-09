import useSWR, { useSWRConfig } from 'swr'
import { api } from '../api'
import type { AbsenceInput, Creneau, EdtLigne, RolePermanence } from '../types'
import { useSession } from './session'

/**
 * La direction (directeur, professeurs avec les mêmes droits) et l'admin gèrent ; les professeurs consultent.
 * En mode test (admin qui voit l'appli comme le directeur), tout est affiché ; la base refuse seulement les modifications.
 */
export function useGereEffectifs() {
  const me = useSession()
  return me.role === 'admin' || (me.role === 'professeur' && !!me.direction)
}

function useRevalider() {
  const { mutate } = useSWRConfig()
  return () => mutate((k) => Array.isArray(k) && ['planning', 'compteurs-perm', 'edt', 'absences-profs', 'contacts-profs'].includes(k[0] as string))
}

export const usePlanning = (debut: string, fin: string) => useSWR(['planning', debut, fin], () => api.listPlanning(debut, fin))
export const useCompteursPermanences = () => useSWR(['compteurs-perm'], () => api.listCompteursPermanences())
export const useEmploiDuTemps = () => useSWR(['edt'], () => api.listEmploiDuTemps())
export const useAbsencesProfs = (debut: string, fin: string) => useSWR(['absences-profs', debut, fin], () => api.listAbsencesProfs(debut, fin))
export function useContactsProfs() {
  const gere = useGereEffectifs()
  return useSWR(gere ? ['contacts-profs'] : null, () => api.listContactsProfs())
}

export function useActionsEffectifs() {
  const revalider = useRevalider()
  const apres = async <T>(p: Promise<T>) => { const r = await p; await revalider(); return r }
  return {
    choisir: (date: string, creneau: Creneau, role: RolePermanence, profId: string | null) => apres(api.choisirPermanence(date, creneau, role, profId)),
    recalculer: () => apres(api.recalculerPermanences()),
    presence: (profId: string, date: string, creneau: Creneau, present: boolean) => apres(api.setPresenceProf(profId, date, creneau, present)),
    saveEdt: (profId: string, lignes: Omit<EdtLigne, 'prof_id'>[]) => apres(api.saveEmploiDuTemps(profId, lignes)),
    saveAbsence: (a: AbsenceInput) => apres(api.saveAbsenceProf(a)),
    deleteAbsence: (id: string) => apres(api.deleteAbsenceProf(id)),
    saveContact: (profId: string, email: string, tel: string) => apres(api.saveContactProf(profId, email, tel)),
  }
}
