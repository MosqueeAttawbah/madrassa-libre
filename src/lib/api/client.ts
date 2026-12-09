import type { PostgrestError } from '@supabase/supabase-js'
import { supabase } from '../supabase'

export type ApiErrorCode = 'unauthorized' | 'forbidden' | 'network' | 'validation' | 'not_found' | 'unknown'

export class ApiError extends Error {
  readonly code: ApiErrorCode
  constructor(code: ApiErrorCode, message: string) {
    super(message)
    this.code = code
  }
}

const onUnauthorized = () => void supabase.auth.signOut()

/** Convertit une erreur Supabase/PostgREST en ApiError typée ; un 401 déconnecte. */
export function toApiError(e: unknown): ApiError {
  if (e instanceof ApiError) return e
  if (e instanceof TypeError || (e as Error)?.message?.includes('Failed to fetch')) {
    return new ApiError('network', 'Connexion impossible. Vérifiez le réseau.')
  }
  const pe = e as Partial<PostgrestError> & { status?: number }
  if (pe.code === 'PGRST301' || pe.code === '401' || pe.status === 401) {
    onUnauthorized()
    return new ApiError('unauthorized', 'Session expirée, reconnectez-vous.')
  }
  if (pe.code === '42501') return new ApiError('forbidden', "Vous n'avez pas les droits pour cette action.")
  if (pe.code === 'PGRST116') return new ApiError('not_found', 'Élément introuvable.')
  if (pe.code === 'P0001' || pe.code === '23514' || pe.code === '23505') {
    return new ApiError('validation', pe.message ?? 'Données invalides.')
  }
  return new ApiError('unknown', pe.message ?? 'Erreur inconnue.')
}

/** Déballe { data, error } en lançant une ApiError. */
export async function unwrap<T>(p: PromiseLike<{ data: T | null; error: unknown }>): Promise<T> {
  let res: { data: T | null; error: unknown }
  try {
    res = await p
  } catch (e) {
    throw toApiError(e)
  }
  if (res.error) throw toApiError(res.error)
  return res.data as T
}
