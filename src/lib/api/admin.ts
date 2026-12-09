import { supabase } from '../supabase'
import { toCents } from '../format'
import type { OverviewStats, ProfileRow } from '../types'
import type { Api } from './contract'
import { unwrap } from './client'

interface StatsRow extends Omit<OverviewStats, 'encaisse_mois_cents' | 'reste_a_recouvrer_cents' | 'encaissements_par_mois'> {
  encaisse_mois: number
  reste_a_recouvrer: number
  encaissements_par_mois: { mois: string; total: number }[]
}

export const adminApi: Pick<Api, 'getOverviewStats' | 'listProfiles'> = {
  async getOverviewStats() {
    const { encaisse_mois, reste_a_recouvrer, encaissements_par_mois, ...s } = (await unwrap(supabase.rpc('stats_admin'))) as StatsRow
    return {
      ...s,
      encaisse_mois_cents: toCents(encaisse_mois),
      reste_a_recouvrer_cents: toCents(reste_a_recouvrer),
      encaissements_par_mois: encaissements_par_mois.map((m) => ({ mois: m.mois, total_cents: toCents(m.total) })),
      presence_par_semaine: s.presence_par_semaine.map((p) => ({ semaine: p.semaine, taux: Number(p.taux) })),
    }
  },

  async listProfiles() {
    const rows = (await unwrap(
      supabase.from('profiles').select('id, nom, prenom, role, email, telephone, family_id, actif, direction, stagiaire, statut_prof, compte_ecole, families(nom_famille)').order('nom'),
    )) as unknown as (Omit<ProfileRow, 'famille'> & { families: { nom_famille: string } | null })[]
    return rows.map(({ families, ...p }): ProfileRow => ({ ...p, famille: families?.nom_famille ?? null }))
  },
}
