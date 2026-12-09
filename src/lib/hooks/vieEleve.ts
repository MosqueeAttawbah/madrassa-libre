import useSWR, { useSWRConfig } from 'swr'
import { api } from '../api'
import type { Bulletin, IncidentInput, Periode } from '../types'
import { useSession } from './session'

/** Élèves à qui il manque une information (bouton « ⚠️ Infos manquantes » des professeurs). */
export function useMissingInfo() {
  const me = useSession()
  const actif = ['professeur', 'admin', 'secretariat'].includes(me.role)
  const r = useSWR(actif ? ['infos-manquantes', me.effective_id] : null, () => api.listMissingInfo())
  const { mutate } = useSWRConfig()
  const completer = async (studentId: string, date: string | null, genre: 'F' | 'M' | null) => {
    await api.completeStudent(studentId, date, genre)
    await Promise.all([r.mutate(), mutate((k) => Array.isArray(k) && ['roster', 'class-roster'].includes(k[0] as string))])
  }
  return { ...r, completer }
}

export function useIncidents(studentId: string | null) {
  const r = useSWR(studentId ? ['incidents', studentId] : null, () => api.listIncidents(studentId!))
  return {
    ...r,
    ajouter: async (input: IncidentInput) => { await api.addIncident(input); await r.mutate() },
    supprimer: async (id: string) => { await api.deleteIncident(id); await r.mutate() },
  }
}

export function useBulletins(classId: string, periode: Periode) {
  const r = useSWR(['bulletins', classId, periode], () => api.listBulletins(classId, periode))
  const enregistrer = async (b: Bulletin) => {
    await api.saveBulletin(b)
    await r.mutate((l) => [...(l ?? []).filter((x) => x.student_id !== b.student_id), b], { revalidate: false })
  }
  return { ...r, enregistrer }
}

/** Trimestre en cours d'après la date (T1 sept.–déc., T2 janv.–mars, T3 avr.–août). */
export function periodeCourante(d = new Date()): Periode {
  const m = d.getMonth() + 1
  return m >= 9 ? 'T1' : m <= 3 ? 'T2' : 'T3'
}
/** Bornes d'un trimestre pour l'année scolaire « 2026-2027 ». */
export function bornesPeriode(annee: string, p: Periode): [string, string] {
  const [a1, a2] = annee.split('-')
  return p === 'T1' ? [`${a1}-09-01`, `${a1}-12-31`] : p === 'T2' ? [`${a2}-01-01`, `${a2}-03-31`] : [`${a2}-04-01`, `${a2}-08-31`]
}
export const LIBELLE_PERIODE: Record<Periode, string> = { T1: '1er trimestre', T2: '2e trimestre', T3: '3e trimestre' }
