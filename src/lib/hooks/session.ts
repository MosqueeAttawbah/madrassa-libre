import useSWR from 'swr'
import { useAuth } from '../../auth/AuthProvider'
import { api } from '../api'
import type { Role, Whoami } from '../types'

/** Pour les écrans protégés : l'utilisateur est forcément chargé. */
export function useSession(): Whoami {
  const { me } = useAuth()
  if (!me) throw new Error('Session non chargée')
  return me
}

export const useRole = (): Role => useSession().role

/** Clé de cache liée à l'identité effective (le mode test ne mélange jamais les données). */
export const useScope = () => useSession().effective_id

export function useParametres() {
  return useSWR('parametres', () => api.getParametres(), { revalidateOnFocus: false, dedupingInterval: 600_000 })
}
