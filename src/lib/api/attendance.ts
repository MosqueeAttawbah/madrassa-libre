import { supabase } from '../supabase'
import type { AttendanceRecord, Passage } from '../types'
import type { Api } from './contract'
import { unwrap } from './client'

const COLS = 'student_id, class_id, date_seance, creneau, statut, remarque, minutes_retard, parti_a, saisi_par'

export const attendanceApi: Pick<Api, 'getClassAttendance' | 'getClassAttendanceHistory' | 'submitRollCall' | 'getRollCallPassages' | 'getChildrenAttendance'> = {
  async getClassAttendance(classId, date, creneau) {
    return (await unwrap(
      supabase.from('attendance').select(COLS).eq('class_id', classId).eq('date_seance', date).eq('creneau', creneau),
    )) as AttendanceRecord[]
  },

  async getClassAttendanceHistory(classId, debut, fin) {
    const rows = (await unwrap(
      supabase.from('attendance').select(`${COLS}, students(prenom, nom)`).eq('class_id', classId)
        .gte('date_seance', debut).lte('date_seance', fin).order('date_seance'),
    )) as unknown as (AttendanceRecord & { students: { prenom: string; nom: string } | null })[]
    return rows.map(({ students, ...r }) => ({ ...r, eleve: students ? `${students.prenom} ${students.nom}` : null }))
  },

  // Un seul appel serveur : écarts avec l'appel précédent et alertes à la direction calculés par la base
  async submitRollCall(classId, date, creneau, records) {
    const r = (await unwrap(supabase.rpc('enregistrer_appel', {
      p_class: classId, p_date: date, p_creneau: creneau,
      p_records: records.map((x) => ({ ...x, minutes_retard: x.statut === 'RETARD' ? x.minutes_retard : null })),
    }))) as { ecarts: number; non_expliques: number }
    return { ecarts: r.ecarts, non_expliques: r.non_expliques }
  },

  async getRollCallPassages(classId, date, creneau) {
    return (await unwrap(supabase.rpc('appels_seance', { p_class: classId, p_date: date, p_creneau: creneau }))) as Passage[]
  },

  // La RLS limite automatiquement aux enfants de la famille connectée
  async getChildrenAttendance(since) {
    return (await unwrap(
      supabase.from('attendance').select(COLS).gte('date_seance', since).order('date_seance', { ascending: false }),
    )) as AttendanceRecord[]
  },
}
