import { supabase } from '../supabase'
import type { ClassCard, Classe, EleveTrouve, InscriptionResultat, PaiementLibre, RosterEntry } from '../types'
import type { Api } from './contract'
import { unwrap } from './client'

/** Ordre des niveaux : TAHDIRI 1A … FASL ASSAABI' 10B (d'après le numéro), puis les classes sans numéro (HIFDH…). */
export function trierClasses<T extends { nom_classe: string }>(liste: T[]): T[] {
  const cle = (nom: string) => {
    const m = nom.match(/(\d+)\s*([A-Za-z]?)\s*$/) ?? nom.match(/(\d+)\s*([A-Za-z]?)/)
    return m ? [Number(m[1]), (m[2] ?? '').toUpperCase(), nom] as const : [Infinity, '', nom] as const
  }
  return [...liste].sort((a, b) => {
    const [na, la, sa] = cle(a.nom_classe); const [nb, lb, sb] = cle(b.nom_classe)
    return na - nb || la.localeCompare(lb) || sa.localeCompare(sb, 'fr')
  })
}

export const classesApi: Pick<Api, 'getTeacherClasses' | 'listClasses' | 'getClass' | 'getClassRoster' | 'searchStudents' | 'enrollStudent' | 'updateClass' | 'getMainTeacher'
  | 'listClassAliases' | 'setClassAlias' | 'listVacances' | 'saveVacances' | 'deleteVacances' | 'listPaiementsLibres' | 'rattacherPaiementLibre'> = {
  async updateClass(classId, nom, teacherId, groupe) {
    await unwrap(supabase.rpc('modifier_classe', { p_class: classId, p_nom: nom, p_teacher: teacherId, p_groupe: groupe }))
  },

  async listClassAliases() {
    const rows = (await unwrap(supabase.from('classes_alias').select('class_id, alias'))) as { class_id: string; alias: string }[]
    return Object.fromEntries(rows.map((r) => [r.class_id, r.alias]))
  },

  async setClassAlias(classId, alias) {
    const { data } = await supabase.auth.getUser()
    if (!data.user) throw new Error('Session expirée.')
    await unwrap(alias
      ? supabase.from('classes_alias').upsert({ prof_id: data.user.id, class_id: classId, alias: alias.trim() })
      : supabase.from('classes_alias').delete().eq('class_id', classId).eq('prof_id', data.user.id))
  },

  async listVacances() {
    const rows = (await unwrap(supabase.from('periodes_vacances').select('*, jours_cours(jour)').order('debut'))) as
      { id: string; nom: string; debut: string; fin: string; jours_cours: { jour: string }[] }[]
    return rows.map(({ jours_cours, ...p }) => ({ ...p, jours: jours_cours.map((j) => j.jour).sort() }))
  },

  async saveVacances({ id, jours, ...p }) {
    const row = (await unwrap(id
      ? supabase.from('periodes_vacances').update(p).eq('id', id).select('id').single()
      : supabase.from('periodes_vacances').insert(p).select('id').single())) as { id: string }
    await unwrap(supabase.from('jours_cours').delete().eq('periode_id', row.id))
    if (jours.length) await unwrap(supabase.from('jours_cours').insert(jours.map((jour) => ({ periode_id: row.id, jour }))))
  },

  async deleteVacances(id) {
    await unwrap(supabase.from('periodes_vacances').delete().eq('id', id))
  },

  async listPaiementsLibres() {
    const rows = (await unwrap(supabase.from('paiements_helloasso_libres').select('*').eq('statut', 'A_RATTACHER').order('recu_le'))) as
      (Omit<PaiementLibre, 'montant_cents'> & { montant: number })[]
    return rows.map(({ montant, ...r }) => ({ ...r, montant_cents: Math.round(Number(montant) * 100) }))
  },

  async rattacherPaiementLibre(id, familyId) {
    return (await unwrap(supabase.rpc('rattacher_paiement_helloasso', { p_id: id, p_family: familyId }))) as { reference: string | null }
  },

  async getMainTeacher(classId) {
    return (await unwrap(supabase.rpc('prof_principal', { p_class: classId }))) as string | null
  },

  async getTeacherClasses(teacherId, annee, today) {
    let q = supabase.from('classes').select('*, class_students(count)').eq('annee_scolaire', annee).order('nom_classe')
    if (teacherId) q = q.eq('teacher_id', teacherId)
    const rows = (await unwrap(q)) as (Classe & { class_students: { count: number }[] })[]
    const ids = rows.map((r) => r.id)
    const faits = ids.length
      ? ((await unwrap(supabase.from('attendance').select('class_id').in('class_id', ids).eq('date_seance', today))) as { class_id: string }[])
      : []
    const done = new Set(faits.map((a) => a.class_id))
    return trierClasses(rows).map(({ class_students, ...c }): ClassCard => ({
      ...c, effectif: class_students[0]?.count ?? 0, appel_fait_aujourdhui: done.has(c.id),
    }))
  },

  async listClasses(annee) {
    return trierClasses((await unwrap(supabase.from('classes').select('*').eq('annee_scolaire', annee).order('nom_classe'))) as Classe[])
  },

  async getClass(classId) {
    return (await unwrap(supabase.from('classes').select('*').eq('id', classId).single())) as Classe
  },

  // Les professeurs ne lisent plus les fiches familles : la base ne renvoie que noms et téléphones (RPC roster_classe)
  async getClassRoster(classId) {
    return (await unwrap(supabase.rpc('roster_classe', { p_class: classId }))) as RosterEntry[]
  },

  async searchStudents(q, annee) {
    return (await unwrap(supabase.rpc('rechercher_eleves', { p_q: q, p_annee: annee }))) as EleveTrouve[]
  },

  async enrollStudent(classId, studentId, eleve) {
    return (await unwrap(supabase.rpc('inscrire_eleve_appel', { p_class: classId, p_student: studentId, p_eleve: eleve ?? null }))) as InscriptionResultat
  },
}
