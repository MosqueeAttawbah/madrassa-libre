import { useEffect, useId } from 'react'
import useSWR, { useSWRConfig } from 'swr'
import { api } from '../api'
import { USE_MOCKS } from '../env'
import { supabase } from '../supabase'
import { useScope } from './session'

export function usePendingChanges(scope: 'pending' | 'decided') {
  const swr = useSWR(['changes', useScope(), scope], () => api.listChangeRequests(scope))
  const { mutate } = swr
  const instance = useId()
  // Temps réel : toute nouvelle demande apparaît sans recharger
  useEffect(() => {
    if (USE_MOCKS) return
    const canal = supabase.channel(`changes-${scope}-${instance}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'pending_changes' }, () => void mutate())
      .subscribe()
    return () => { void supabase.removeChannel(canal) }
  }, [scope, mutate, instance])
  return swr
}

export function useReviewChangeRequest() {
  const { mutate } = useSWRConfig()
  return async (id: string, decision: 'APPROUVE' | 'REJETE', comment?: string, patch?: Record<string, unknown>) => {
    await api.reviewChangeRequest(id, decision, comment, patch)
    void mutate((k) => Array.isArray(k) && ['changes', 'overview', 'balances', 'classes', 'roster'].includes(k[0] as string))
  }
}

export const useOverviewStats = () => useSWR(['overview', useScope()], () => api.getOverviewStats())
export const useProfiles = () => useSWR(['profiles', useScope()], () => api.listProfiles())
export const useFamiliesLite = () => useSWR(['families-lite', useScope()], () => api.listFamiliesLite())
