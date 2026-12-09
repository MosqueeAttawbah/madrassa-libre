import useSWR, { useSWRConfig } from 'swr'
import { api } from '../api'
import type { AccountInput, BaremeRow, ClasseInput, EnfantFiche, FamilyInput, ImportPayload, StatutProf, StudentInput } from '../types'
import { useParametres, useScope } from './session'

/** Revalide toutes les clés SWR dont le préfixe figure dans la liste. */
function useRevalidate() {
  const { mutate } = useSWRConfig()
  return (...names: string[]) => mutate((k) => Array.isArray(k) && names.includes(k[0] as string))
}

const AFTER_STUDENT = ['students-admin', 'roster', 'family-students', 'children', 'balances', 'students-lite', 'teacher-classes', 'overview']

export function useStudentsAdmin() {
  const { data: p } = useParametres()
  const scope = useScope()
  return useSWR(p ? ['students-admin', scope, p.annee_courante] : null, () => api.listStudentsAdmin(p!.annee_courante))
}

export function useSaveStudent() {
  const { data: p } = useParametres()
  const revalidate = useRevalidate()
  return async (input: StudentInput, classIds: string[]) => {
    const s = await api.saveStudent(input, classIds, p!.annee_courante)
    void revalidate(...AFTER_STUDENT)
    return s
  }
}

/** Fiche famille ; à la création, les enfants saisis sur la fiche sont créés (et inscrits dans leur classe). */
export function useSaveFamily() {
  const { data: p } = useParametres()
  const revalidate = useRevalidate()
  return async (input: FamilyInput, enfants: EnfantFiche[] = []) => {
    const f = await api.saveFamily(input)
    const echecs: string[] = []
    for (const e of enfants) {
      try {
        await api.saveStudent({ family_id: f.id, nom: e.nom.trim() || f.resp1_nom, prenom: e.prenom.trim(), date_naissance: e.date_naissance,
          genre: e.genre, statut: 'ACTIF', infos_importantes: e.infos_importantes?.trim() || null }, e.class_id ? [e.class_id] : [], p!.annee_courante)
      } catch { echecs.push(e.prenom) }
    }
    void revalidate('balances', 'family', 'families-lite', 'students-admin', 'roster', ...AFTER_STUDENT)
    return Object.assign(f, { enfantsNonCrees: echecs })
  }
}

export function useSaveClass() {
  const { data: p } = useParametres()
  const revalidate = useRevalidate()
  return async (input: ClasseInput) => {
    const c = await api.saveClass(input, p!.annee_courante)
    void revalidate('classes', 'teacher-classes', 'class')
    return c
  }
}

export function useDeleteClass() {
  const revalidate = useRevalidate()
  return async (id: string) => {
    await api.deleteClass(id)
    void revalidate('classes', 'teacher-classes')
  }
}

export function useAccountActions() {
  const revalidate = useRevalidate()
  return {
    create: async (accounts: AccountInput[]) => {
      const r = await api.createAccounts(accounts)
      void revalidate('profiles')
      return r
    },
    setActive: async (id: string, actif: boolean) => { await api.setAccountActive(id, actif); void revalidate('profiles') },
    setStatutProf: async (id: string, statut: StatutProf) => { await api.setStatutProf(id, statut); void revalidate('profiles') },
    resetPassword: (id: string, password: string) => api.resetPassword(id, password),
  }
}

export function useBareme() {
  const { data: p } = useParametres()
  return useSWR(p ? ['bareme', p.annee_courante] : null, () => api.getBareme(p!.annee_courante))
}

export function useSaveBareme() {
  const { data: p } = useParametres()
  const revalidate = useRevalidate()
  return async (rows: BaremeRow[]) => {
    await api.saveBareme(p!.annee_courante, rows)
    void revalidate('bareme', 'balances', 'overview')
  }
}

export function useImport() {
  const revalidate = useRevalidate()
  return {
    importData: (payload: ImportPayload) => api.importData(payload),
    createAccounts: (accounts: AccountInput[]) => api.createAccounts(accounts),
    done: () => revalidate(...AFTER_STUDENT, 'classes', 'profiles', 'families-lite', 'family'),
  }
}
