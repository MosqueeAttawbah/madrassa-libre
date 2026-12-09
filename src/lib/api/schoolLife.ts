import { supabase } from '../supabase'
import type { Ecart, ProfEquipe } from '../types'
import type { Api } from './contract'
import { unwrap } from './client'

/** Vie scolaire : écarts entre deux appels, équipe de direction (directeur + 2 adjoints). */
export const schoolLifeApi: Pick<Api, 'listEcarts' | 'resolveEcart' | 'listTeachersTeam' | 'setDirection'> = {
  async listEcarts(scope) {
    return (await unwrap(supabase.rpc('liste_ecarts', { p_etat: scope, p_limite: scope === 'A_TRAITER' ? 200 : 60 }))) as Ecart[]
  },
  async resolveEcart(id, motif, commentaire) {
    await unwrap(supabase.rpc('traiter_ecart', { p_id: id, p_motif: motif, p_commentaire: commentaire }))
  },
  async listTeachersTeam() {
    return (await unwrap(supabase.rpc('professeurs_equipe'))) as ProfEquipe[]
  },
  async setDirection(profileId, niveau) {
    await unwrap(supabase.rpc('definir_direction', { p_profile: profileId, p_niveau: niveau }))
  },
}
