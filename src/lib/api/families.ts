import { supabase } from '../supabase'
import { toCents } from '../format'
import type { CompteFamille, DemandeAcces, Family, FamilleLite, FamilyBalance, Student, StudentLite } from '../types'
import type { Api } from './contract'
import { unwrap } from './client'

export const toBalance = (r: Record<string, unknown>): FamilyBalance => {
  const { total_du, total_regle, solde, ...rest } = r
  return {
    ...(rest as unknown as Omit<FamilyBalance, 'total_du_cents' | 'total_regle_cents' | 'solde_cents'>),
    total_du_cents: toCents(total_du as number),
    total_regle_cents: toCents(total_regle as number),
    solde_cents: toCents(solde as number),
    nb_eleves: Number(r.nb_eleves),
  }
}

export const familiesApi: Pick<Api,
  'getFamily' | 'getFamilyStudents' | 'listFamilyBalances' | 'getFamilyBalance' | 'listStudentsLite' | 'listFamiliesLite' | 'setImportantInfo'
  | 'requestCredentials' | 'requestAccess' | 'listAccessRequests' | 'resolveAccessRequest' | 'listFamilyAccounts' | 'setFamilyEmail'> = {
  async requestCredentials(email) {
    const { data, error } = await supabase.functions.invoke('envoyer-identifiants', { body: { email } })
    if (error) {
      const corps = await (error as { context?: Response }).context?.json?.().catch(() => null)
      throw new Error((corps as { error?: string } | null)?.error ?? 'Envoi impossible pour le moment.')
    }
    return (data as { indisponible?: boolean }).indisponible ? 'indisponible' : 'envoye'
  },

  async requestAccess(input) {
    await unwrap(supabase.rpc('demander_acces', { p: input }))
  },

  async listAccessRequests() {
    return (await unwrap(supabase.from('demandes_acces').select('*').eq('statut', 'NOUVELLE').order('cree_le'))) as DemandeAcces[]
  },

  async resolveAccessRequest(id, statut, familyId) {
    await unwrap(supabase.from('demandes_acces').update({ statut, family_id: familyId ?? null }).eq('id', id))
  },

  async listFamilyAccounts(familyId) {
    return (await unwrap(supabase.from('profiles').select('id, email, prenom, nom').eq('family_id', familyId).eq('role', 'famille').eq('actif', true))) as CompteFamille[]
  },

  async setFamilyEmail(familyId, email) {
    await unwrap(supabase.from('families').update({ email_principal: email }).eq('id', familyId))
  },

  async getFamily(familyId) {
    return (await unwrap(supabase.from('families').select('*').eq('id', familyId).single())) as Family
  },

  async getFamilyStudents(familyId) {
    return (await unwrap(
      supabase.from('students').select('*').eq('family_id', familyId).eq('statut', 'ACTIF').order('date_naissance'),
    )) as Student[]
  },

  async listFamilyBalances() {
    const rows = (await unwrap(supabase.from('family_balance').select('*').order('nom_famille'))) as Record<string, unknown>[]
    return rows.map(toBalance)
  },

  async getFamilyBalance(familyId) {
    const row = (await unwrap(supabase.from('family_balance').select('*').eq('family_id', familyId).maybeSingle())) as Record<string, unknown> | null
    return row ? toBalance(row) : null
  },

  async listStudentsLite() {
    return (await unwrap(supabase.from('students').select('id, family_id, nom, prenom').eq('statut', 'ACTIF'))) as StudentLite[]
  },

  async setImportantInfo(studentId, texte) {
    await unwrap(supabase.rpc('maj_infos_importantes', { p_student: studentId, p_texte: texte }))
  },

  async listFamiliesLite() {
    return (await unwrap(
      supabase.from('families').select('id, code_famille, nom_famille, resp1_prenom, resp1_nom, resp1_tel, resp2_prenom, resp2_nom, resp2_tel').order('nom_famille'),
    )) as FamilleLite[]
  },
}
