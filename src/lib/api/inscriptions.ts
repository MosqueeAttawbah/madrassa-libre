import { supabase } from '../supabase'
import type { CampagneInscription, DemandeInscription, FamillePourInscription, NoticeStatut } from '../types'
import type { Api } from './contract'
import { unwrap } from './client'

/** Réinscriptions, non-réinscriptions et nouvelles inscriptions (migration 43). Les règles sont dans la base. */
export const inscriptionsApi: Pick<Api, 'listCampaigns' | 'openCampaign' | 'setCampaignDeadline' | 'listInscriptions' | 'listFamiliesForInscription' | 'getNotice' | 'acceptNotice'
  | 'requestInscription' | 'decideInscription' | 'assignInscription' | 'switchSchoolYear'> = {
  async listCampaigns() {
    return (await unwrap(supabase.from('campagnes_inscription').select('annee_cible, ouverte, date_limite, basculee_le')
      .order('annee_cible', { ascending: false }))) as CampagneInscription[]
  },
  async openCampaign(annee, dateLimite, ouverte) {
    return (await unwrap(supabase.rpc('ouvrir_campagne', { p_annee: annee, p_date_limite: dateLimite, p_ouverte: ouverte }))) as string
  },
  async setCampaignDeadline(annee, date) {
    await unwrap(supabase.rpc('fixer_date_limite', { p_annee: annee, p_date: date }))
  },
  async listInscriptions(annee) {
    return (await unwrap(supabase.rpc('liste_inscriptions', { p_annee: annee }))) as DemandeInscription[]
  },
  async listFamiliesForInscription() {
    return (await unwrap(supabase.rpc('familles_pour_inscription'))) as FamillePourInscription[]
  },
  async getNotice(familyId) {
    return (await unwrap(supabase.rpc('notice_famille', { p_family: familyId }))) as NoticeStatut | null
  },
  async acceptNotice(familyId, sante) {
    return (await unwrap(supabase.rpc('accepter_notice', { p_family: familyId, p_sante: sante }))) as NoticeStatut
  },
  async requestInscription(annee, familyId, studentId, reinscrire, enfant, commentaire) {
    return (await unwrap(supabase.rpc('demander_inscription', {
      p_annee: annee, p_family: familyId, p_student: studentId, p_reinscrire: reinscrire, p_eleve: enfant ?? null, p_commentaire: commentaire ?? null,
    }))) as { id: string; statut: DemandeInscription['statut'] }
  },
  async decideInscription(id, valider, commentaire) {
    return (await unwrap(supabase.rpc('decider_inscription', { p_demande: id, p_valider: valider, p_commentaire: commentaire ?? null }))) as string
  },
  async assignInscription(id, classId) {
    await unwrap(supabase.rpc('affecter_inscription', { p_demande: id, p_class: classId }))
  },
  async switchSchoolYear(annee) {
    return (await unwrap(supabase.rpc('basculer_annee', { p_annee: annee }))) as { classes: number; eleves: number; archives: number }
  },
}
