import { supabase } from '../supabase'
import type { ChangeRequestInput, PendingChange } from '../types'
import type { Api } from './contract'
import { unwrap } from './client'

const SELECT = '*, auteur:profiles!pending_changes_auteur_id_fkey(nom, prenom)'

/**
 * Infos parent facultatives saisies par le professeur. Sans téléphone, la base crée l'élève « sans fiche famille »
 * et conserve ces indications (students.infos_famille) pour éviter des recherches ultérieures.
 */
function famillePartielle(input: Extract<ChangeRequestInput, { kind: 'add' }>) {
  const r = input.responsable
  if (!r.prenom && !r.nom && !r.tel) return {}
  return { famille: { nom_famille: input.eleve.nom, resp1_nom: r.nom || (r.tel ? input.eleve.nom : ''), resp1_prenom: r.prenom,
    resp1_lien: r.lien, resp1_tel: r.tel } }
}

/** Traduit une demande métier en ligne pending_changes (format attendu par les triggers SQL). */
export interface PendingRow {
  table_cible: PendingChange['table_cible']
  action: PendingChange['action']
  record_id: string | null
  donnees_proposees: Record<string, unknown>
  commentaire_auteur?: string | null
}

export function toPendingRow(input: ChangeRequestInput): PendingRow {
  switch (input.kind) {
    case 'remove':
      return { table_cible: 'class_student', action: 'SUPPRESSION', record_id: input.student_id,
        donnees_proposees: { class_id: input.class_id }, commentaire_auteur: input.motif }
    case 'move':
      return { table_cible: 'class_student', action: 'TRANSFERT_CLASSE', record_id: input.student_id,
        donnees_proposees: { class_id: input.class_id, to_class_id: input.to_class_id }, commentaire_auteur: input.motif }
    case 'add':
      return { table_cible: 'student', action: 'CREATION', record_id: null, commentaire_auteur: input.motif,
        donnees_proposees: { class_id: input.class_id, ...input.eleve, ...famillePartielle(input) } }
    case 'contact':
      return { table_cible: 'family', action: 'MODIFICATION', record_id: input.family_id, donnees_proposees: input.changes }
    case 'phones':
      // Famille connue : ses numéros ; élève sans fiche : la fiche est créée à la validation
      return input.family_id
        ? { table_cible: 'family', action: 'MODIFICATION', record_id: input.family_id, donnees_proposees: input.changes, commentaire_auteur: input.motif || null }
        : { table_cible: 'student', action: 'MODIFICATION', record_id: input.student_id, donnees_proposees: { famille: input.famille ?? {} },
            commentaire_auteur: input.motif || null }
    case 'fiche':
      return { table_cible: 'student', action: 'MODIFICATION', record_id: input.student_id, commentaire_auteur: input.motif || null,
        donnees_proposees: { ...input.eleve, ...(input.famille ? { famille: input.famille } : {}) } }
    case 'class-name':
      return { table_cible: 'class', action: 'MODIFICATION', record_id: input.class_id, donnees_proposees: { nom_classe: input.nom_classe },
        commentaire_auteur: input.motif }
  }
}

export const requestsApi: Pick<Api, 'createChangeRequest' | 'listMyRequests' | 'listChangeRequests' | 'reviewChangeRequest'> = {
  async createChangeRequest(input) {
    await unwrap(supabase.from('pending_changes').insert(toPendingRow(input)))
  },

  async listMyRequests(authorId) {
    return (await unwrap(
      supabase.from('pending_changes').select(SELECT).eq('auteur_id', authorId).order('date_demande', { ascending: false }).limit(30),
    )) as PendingChange[]
  },

  async listChangeRequests(scope) {
    const q = supabase.from('pending_changes').select(SELECT)
    return (await unwrap(scope === 'pending'
      ? q.eq('statut', 'EN_ATTENTE').order('date_demande')
      : q.neq('statut', 'EN_ATTENTE').order('date_decision', { ascending: false }).limit(100))) as PendingChange[]
  },

  async reviewChangeRequest(id, decision, comment, patch) {
    if (patch) {
      const current = (await unwrap(supabase.from('pending_changes').select('donnees_proposees').eq('id', id).single())) as
        { donnees_proposees: Record<string, unknown> }
      await unwrap(supabase.from('pending_changes').update({ donnees_proposees: { ...current.donnees_proposees, ...patch } }).eq('id', id))
    }
    await unwrap(supabase.rpc('decider_demande', { p_id: id, p_decision: decision, p_motif: comment ?? null }))
  },
}
