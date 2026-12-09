import { supabase } from '../supabase'
import { toCents } from '../format'
import type { AccountResult, Classe, Family, ImportResult, Student, StudentAdmin } from '../types'
import type { Api } from './contract'
import { ApiError, toApiError, unwrap } from './client'

type ManagementApi = Pick<Api,
  'saveFamily' | 'listStudentsAdmin' | 'saveStudent' | 'saveClass' | 'deleteClass' | 'createAccounts'
  | 'setAccountActive' | 'setStatutProf' | 'resetPassword' | 'getBareme' | 'saveBareme' | 'importData'>

/** Appel de la fonction Edge « creer-compte » (création en lot, activation, mot de passe). */
async function invokeComptes<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke('creer-compte', { body })
  if (error) {
    const detail = await (error as { context?: Response }).context?.json?.().catch(() => null)
    throw new ApiError('validation', (detail as { error?: string } | null)?.error ?? error.message)
  }
  if ((data as { error?: string })?.error) throw new ApiError('validation', (data as { error: string }).error)
  return data as T
}

export const managementApi: ManagementApi = {
  async saveFamily({ id, ...input }) {
    const row = { ...input, nom_famille: input.nom_famille.trim().toUpperCase(), resp1_nom: input.resp1_nom.trim().toUpperCase() }
    const q = id
      ? supabase.from('families').update(row).eq('id', id).select().single()
      : supabase.from('families').insert(row).select().single()
    return (await unwrap(q)) as Family
  },

  async listStudentsAdmin(annee) {
    const rows = (await unwrap(
      supabase.from('students').select('*, families(nom_famille), class_students(class_id, classes(annee_scolaire))').order('nom').order('prenom'),
    )) as unknown as (Student & { families: { nom_famille: string } | null; class_students: { class_id: string; classes: { annee_scolaire: string } | null }[] })[]
    return rows.map(({ families, class_students, ...s }): StudentAdmin => ({
      ...s, famille: families?.nom_famille ?? '—',
      class_ids: class_students.filter((cs) => cs.classes?.annee_scolaire === annee).map((cs) => cs.class_id),
    }))
  },

  async saveStudent({ id, ...input }, classIds, annee) {
    const row = { ...input, nom: input.nom.trim().toUpperCase(), prenom: input.prenom.trim() }
    const student = (await unwrap(id
      ? supabase.from('students').update(row).eq('id', id).select().single()
      : supabase.from('students').insert(row).select().single())) as Student
    // Inscriptions de l'année courante : on aligne exactement sur la sélection
    const annuelles = ((await unwrap(supabase.from('classes').select('id').eq('annee_scolaire', annee))) as { id: string }[]).map((c) => c.id)
    const aRetirer = annuelles.filter((c) => !classIds.includes(c))
    if (aRetirer.length) await unwrap(supabase.from('class_students').delete().eq('student_id', student.id).in('class_id', aRetirer))
    if (classIds.length) {
      await unwrap(supabase.from('class_students').upsert(classIds.map((class_id) => ({ class_id, student_id: student.id })),
        { onConflict: 'class_id,student_id', ignoreDuplicates: true }))
    }
    return student
  },

  async saveClass({ id, ...input }, annee) {
    const row = { ...input, nom_classe: input.nom_classe.trim(), annee_scolaire: annee }
    return (await unwrap(id
      ? supabase.from('classes').update(row).eq('id', id).select().single()
      : supabase.from('classes').insert(row).select().single())) as Classe
  },

  async deleteClass(classId) {
    const { count } = await supabase.from('class_students').select('*', { count: 'exact', head: true }).eq('class_id', classId)
    if (count) throw new ApiError('validation', `Cette classe compte encore ${count} élève(s) : retirez-les d'abord.`)
    await unwrap(supabase.from('classes').delete().eq('id', classId))
  },

  async createAccounts(accounts) {
    const out: AccountResult[] = []
    for (let i = 0; i < accounts.length; i += 25) {
      try {
        const { resultats } = await invokeComptes<{ resultats: AccountResult[] }>({ comptes: accounts.slice(i, i + 25) })
        out.push(...resultats)
      } catch (e) {
        const err = toApiError(e)
        out.push(...accounts.slice(i, i + 25).map((a) => ({ identifiant: a.identifiant, ok: false, error: err.message })))
      }
    }
    return out
  },

  async setAccountActive(profileId, actif) {
    await invokeComptes({ action: 'set_active', id: profileId, actif })
  },

  async setStatutProf(profileId, statut) {
    await unwrap(supabase.rpc('definir_statut_prof', { p_profile: profileId, p_statut: statut }))
  },

  async resetPassword(profileId, password) {
    const r = await invokeComptes<{ identifiant?: string }>({ action: 'reset_password', id: profileId, password })
    return r.identifiant ?? null
  },

  async getBareme(annee) {
    const rows = (await unwrap(supabase.from('bareme_cotisation').select('nb_enfants, montant').eq('annee_scolaire', annee).order('nb_enfants'))) as
      { nb_enfants: number; montant: number }[]
    return rows.map((r) => ({ nb_enfants: r.nb_enfants, montant_cents: toCents(r.montant) }))
  },

  async saveBareme(annee, rows) {
    await unwrap(supabase.from('bareme_cotisation').delete().eq('annee_scolaire', annee))
    await unwrap(supabase.from('bareme_cotisation').insert(rows.map((r) => ({ annee_scolaire: annee, nb_enfants: r.nb_enfants, montant: r.montant_cents / 100 }))))
  },

  async importData(payload) {
    const p = {
      familles: payload.familles.map(({ creer_compte: _c, ...f }) => f),
      classes: payload.classes,
      eleves: payload.eleves,
      paiements: payload.paiements,
    }
    return (await unwrap(supabase.rpc('importer_donnees', { p }))) as ImportResult
  },
}
