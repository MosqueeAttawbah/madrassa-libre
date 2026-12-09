import { supabase } from '../supabase'
import type { Parametres, ReglagesStructure, Whoami } from '../types'
import type { Api } from './contract'
import { unwrap } from './client'

export const sessionApi: Pick<Api, 'whoami' | 'startImpersonation' | 'stopImpersonation' | 'getParametres' | 'updateStructure' | 'uploadStructureFile'> = {
  async whoami() {
    return (await unwrap(supabase.rpc('whoami'))) as Whoami | null
  },
  async startImpersonation(targetId) {
    return (await unwrap(supabase.rpc('start_impersonation', { p_target: targetId, p_minutes: 30 }))) as Whoami
  },
  async stopImpersonation() {
    return (await unwrap(supabase.rpc('stop_impersonation'))) as Whoami | null
  },
  async getParametres() {
    return (await unwrap(supabase.from('parametres').select('*').single())) as Parametres
  },
  async updateStructure(reglages) {
    await unwrap(supabase.rpc('modifier_structure', { p: reglages as ReglagesStructure }))
  },
  /** Dépôt d'un fichier de la structure (logo, règlement) : stockage public « structure », URL publique en retour. */
  async uploadStructureFile(nom, fichier) {
    const chemin = `${nom}-${Date.now()}.${(fichier.name.split('.').pop() || 'bin').toLowerCase()}`
    const { error } = await supabase.storage.from('structure').upload(chemin, fichier, { upsert: false, contentType: fichier.type || undefined, cacheControl: '31536000' })
    if (error) throw new Error(error.message)
    return supabase.storage.from('structure').getPublicUrl(chemin).data.publicUrl
  },
}
