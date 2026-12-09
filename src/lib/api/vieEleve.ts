import { supabase } from '../supabase'
import type { Bulletin, Incident, InfoManquante } from '../types'
import type { Api } from './contract'
import { unwrap } from './client'

/** Suivi de l'élève : infos manquantes, incidents, bulletins (migration 28). */
export const vieEleveApi: Pick<Api,
  'listMissingInfo' | 'completeStudent' | 'listIncidents' | 'addIncident' | 'deleteIncident' | 'listBulletins' | 'saveBulletin'> = {
  async listMissingInfo() {
    return (await unwrap(supabase.rpc('infos_manquantes'))) as InfoManquante[]
  },
  async completeStudent(studentId, dateNaissance, genre) {
    await unwrap(supabase.rpc('completer_eleve', { p_student: studentId, p_date: dateNaissance, p_genre: genre }))
  },
  async listIncidents(studentId) {
    return (await unwrap(supabase.from('incidents').select('*').eq('student_id', studentId)
      .order('date_incident', { ascending: false }).order('cree_le', { ascending: false }))) as Incident[]
  },
  async addIncident(input) {
    const { data } = await supabase.auth.getUser()
    await unwrap(supabase.from('incidents').insert({ ...input, saisi_par: data.user?.id }))
  },
  async deleteIncident(id) {
    const r = await unwrap(supabase.from('incidents').delete().eq('id', id).select('id'))
    if (!(r as unknown[]).length) throw new Error('Seul l’auteur (ou la direction) peut supprimer cet incident.')
  },
  async listBulletins(classId, periode) {
    return (await unwrap(supabase.from('bulletins').select('student_id, class_id, periode, appreciations, appreciation_generale, maj_le')
      .eq('class_id', classId).eq('periode', periode))) as Bulletin[]
  },
  async saveBulletin(b) {
    await unwrap(supabase.from('bulletins').upsert({
      student_id: b.student_id, class_id: b.class_id, periode: b.periode,
      appreciations: b.appreciations, appreciation_generale: b.appreciation_generale?.trim() || null,
    }, { onConflict: 'student_id,class_id,periode' }))
  },
}
