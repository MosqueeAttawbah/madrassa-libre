import useSWR, { useSWRConfig } from 'swr'
import { api } from '../api'
import type { Direction, MotifEcart, Whoami } from '../types'
import { useScope, useSession } from './session'

/** Directeur, adjoints et administrateur : validation des demandes des professeurs, suivi des écarts d'appel. */
export const aDroitsDirection = (me: Whoami) => me.role === 'admin' || (me.role === 'professeur' && !!me.direction)

export function useEcarts(scope: 'A_TRAITER' | 'HISTORIQUE', enabled = true) {
  return useSWR(enabled ? ['ecarts', useScope(), scope] : null, () => api.listEcarts(scope), { refreshInterval: scope === 'A_TRAITER' ? 60_000 : 0 })
}

export function useResolveEcart() {
  const { mutate } = useSWRConfig()
  return async (id: string, motif: MotifEcart, commentaire: string | null) => {
    await api.resolveEcart(id, motif, commentaire)
    await mutate((k) => Array.isArray(k) && k[0] === 'ecarts')
  }
}

export function useTeachersTeam(enabled = true) {
  return useSWR(enabled ? ['team', useSession().effective_id] : null, () => api.listTeachersTeam())
}

export function useSetDirection() {
  const { mutate } = useSWRConfig()
  return async (profileId: string, niveau: Direction | null) => {
    await api.setDirection(profileId, niveau)
    await mutate((k) => Array.isArray(k) && (k[0] === 'team' || k[0] === 'profiles'))
  }
}
