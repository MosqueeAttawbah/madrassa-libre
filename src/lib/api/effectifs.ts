import { supabase } from '../supabase'
import type { AbsenceProf, CompteurPermanence, ContactProf, EdtLigne, Permanence } from '../types'
import type { Api } from './contract'
import { unwrap } from './client'

/** Accueil / do'as et effectifs des professeurs (migration 30). */
export const effectifsApi: Pick<Api,
  'listPlanning' | 'listCompteursPermanences' | 'choisirPermanence' | 'recalculerPermanences' | 'setPresenceProf' | 'listEmploiDuTemps' | 'saveEmploiDuTemps'
  | 'listAbsencesProfs' | 'saveAbsenceProf' | 'deleteAbsenceProf' | 'listContactsProfs' | 'saveContactProf'> = {
  async listPlanning(debut, fin) {
    return (await unwrap(supabase.rpc('planning_permanences', { p_debut: debut, p_fin: fin }))) as Permanence[]
  },
  async listCompteursPermanences() {
    return (await unwrap(supabase.rpc('compteurs_permanences'))) as CompteurPermanence[]
  },
  async choisirPermanence(date, creneau, role, profId) {
    await unwrap(supabase.rpc('choisir_permanence', { p_date: date, p_creneau: creneau, p_role: role, p_prof: profId }))
  },
  async recalculerPermanences() {
    return (await unwrap(supabase.rpc('recalculer_permanences'))) as number
  },
  async setPresenceProf(profId, date, creneau, present) {
    await unwrap(supabase.rpc('definir_presence_prof', { p_prof: profId, p_date: date, p_creneau: creneau, p_present: present }))
  },
  async listEmploiDuTemps() {
    return (await unwrap(supabase.from('emploi_du_temps').select('prof_id, jour, creneau, class_id'))) as EdtLigne[]
  },
  async saveEmploiDuTemps(profId, lignes) {
    await unwrap(supabase.from('emploi_du_temps').delete().eq('prof_id', profId))
    if (lignes.length) await unwrap(supabase.from('emploi_du_temps').insert(lignes.map((l) => ({ ...l, prof_id: profId }))))
  },
  async listAbsencesProfs(debut, fin) {
    return (await unwrap(supabase.from('absences_profs').select('id, prof_id, date_absence, creneau, motif, remplacante_id')
      .gte('date_absence', debut).lte('date_absence', fin).order('date_absence'))) as AbsenceProf[]
  },
  async saveAbsenceProf({ id, ...a }) {
    await unwrap(id ? supabase.from('absences_profs').update(a).eq('id', id)
      : supabase.from('absences_profs').upsert(a, { onConflict: 'prof_id,date_absence,creneau' }))
  },
  async deleteAbsenceProf(id) {
    await unwrap(supabase.from('absences_profs').delete().eq('id', id))
  },
  async listContactsProfs() {
    return (await unwrap(supabase.rpc('contacts_profs'))) as ContactProf[]
  },
  async saveContactProf(profId, email, tel) {
    await unwrap(supabase.rpc('maj_contact_prof', { p_prof: profId, p_email: email, p_tel: tel }))
  },
}
