import { USE_MOCKS } from './env'
import { supabase } from './supabase'
import type { Role } from './types'

export interface CompteLie { id: string; role: Role; prenom: string | null; nom: string }

/** Compte prof <-> famille lié au compte connecté (même e-mail), ou null. */
export async function getCompteLie(): Promise<CompteLie | null> {
  if (USE_MOCKS) return null
  const { data, error } = await supabase.rpc('mon_compte_lie')
  if (error) return null
  return ((data as CompteLie[] | null) ?? [])[0] ?? null
}

/** Ouvre une session sur le compte lié (jeton à usage unique fourni par la fonction Edge changer-compte). */
export async function basculerCompte(): Promise<void> {
  const { data, error } = await supabase.functions.invoke('changer-compte', { body: {} })
  if (error || !data?.token_hash) {
    const detail = await (error as { context?: Response } | null)?.context?.json?.().catch(() => null)
    throw new Error((detail as { error?: string } | null)?.error ?? data?.error ?? 'Bascule impossible.')
  }
  const { error: e2 } = await supabase.auth.verifyOtp({ token_hash: data.token_hash, type: 'magiclink' })
  if (e2) throw new Error(e2.message)
}
