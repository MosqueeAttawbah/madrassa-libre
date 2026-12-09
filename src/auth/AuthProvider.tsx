import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { mutate } from 'swr'
import { api } from '../lib/api'
import { USE_MOCKS } from '../lib/env'
import { mockSession } from '../lib/mocks/api'
import { supabase } from '../lib/supabase'
import { desactiverPush } from '../lib/native/push'
import type { Whoami } from '../lib/types'

type Status = 'loading' | 'signedOut' | 'noProfile' | 'mfa' | 'ready'

interface AuthState {
  status: Status
  me: Whoami | null
  /** Double authentification à faire (admin / secrétariat) : enregistrer le téléphone ou saisir le code. */
  mfa: 'enroler' | 'verifier' | null
  refresh: () => Promise<void>
  impersonate: (targetId: string) => Promise<void>
  stopImpersonation: () => Promise<void>
  signOut: () => Promise<void>
  /** Mode démo uniquement : se connecter comme un profil fictif (RoleSwitcher). */
  signInDemo: (userId: string) => Promise<void>
}

const Ctx = createContext<AuthState | null>(null)

/**
 * Vide tout le cache SWR : indispensable quand l'identité effective change (mode test).
 * Les écrans restés montés (paramètres de l'année, compteurs…) doivent se recharger, sinon ils
 * restent vides et les écrans qui en dépendent chargent indéfiniment. À la déconnexion : pas de rechargement.
 */
const resetCache = (recharger = true) => mutate(() => true, undefined, { revalidate: recharger })

export function AuthProvider({ children }: { children: ReactNode }) {
  const [userId, setUserId] = useState<string | null | undefined>(undefined) // undefined = inconnu
  const [me, setMe] = useState<Whoami | null>(null)
  const [status, setStatus] = useState<Status>('loading')
  const [mfa, setMfa] = useState<'enroler' | 'verifier' | null>(null)

  const refresh = useCallback(async () => {
    try {
      // Administration / secrétariat : la base ne donne rien tant que le code n'est pas saisi (migration 42)
      if (!USE_MOCKS) {
        const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel()
        if (aal?.currentLevel !== 'aal2' && (await supabase.rpc('double_auth_requise')).data === true) {
          setMe(null); setMfa(aal?.nextLevel === 'aal2' ? 'verifier' : 'enroler'); setStatus('mfa')
          return
        }
      }
      setMfa(null)
      const w = await api.whoami()
      setMe(w)
      setStatus(w ? 'ready' : 'noProfile')
    } catch {
      setMe(null)
      setStatus('noProfile')
    }
  }, [])

  useEffect(() => {
    if (USE_MOCKS) {
      // Lien de démo direct : ?demo=u-prof1 (mode démo uniquement)
      const demo = new URLSearchParams(window.location.search).get('demo')
      if (demo) mockSession.setUser(demo)
      setUserId(mockSession.userId)
      return
    }
    supabase.auth.getSession().then(({ data }) => setUserId(data.session?.user.id ?? null))
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setUserId(s?.user.id ?? null))
    return () => sub.subscription.unsubscribe()
  }, [])

  useEffect(() => {
    if (userId === undefined) return
    if (userId === null) { setMe(null); setStatus('signedOut'); return }
    setStatus('loading')
    void refresh()
  }, [userId, refresh])

  // Fin automatique du mode test à expiration
  useEffect(() => {
    if (!me?.impersonating || !me.expires_at) return
    const ms = new Date(me.expires_at).getTime() - Date.now()
    const timer = setTimeout(() => { void resetCache(); void refresh() }, Math.max(ms, 0) + 1000)
    return () => clearTimeout(timer)
  }, [me, refresh])

  const impersonate = useCallback(async (targetId: string) => {
    const w = await api.startImpersonation(targetId)
    await resetCache()
    setMe(w)
  }, [])

  const stopImpersonation = useCallback(async () => {
    const w = await api.stopImpersonation()
    await resetCache()
    setMe(w)
  }, [])

  const signOut = useCallback(async () => {
    if (me?.impersonating) await api.stopImpersonation().catch(() => undefined)
    await resetCache(false)
    if (USE_MOCKS) { mockSession.setUser(null); setUserId(null) } else { await desactiverPush(); await supabase.auth.signOut() }
  }, [me])

  const signInDemo = useCallback(async (id: string) => {
    mockSession.setUser(id)
    await resetCache()
    setUserId(id)
    await refresh()
  }, [refresh])

  return (
    <Ctx.Provider value={{ status, me, mfa, refresh, impersonate, stopImpersonation, signOut, signInDemo }}>
      {children}
    </Ctx.Provider>
  )
}

export function useAuth(): AuthState {
  const ctx = useContext(Ctx)
  if (!ctx) throw new Error('useAuth hors AuthProvider')
  return ctx
}
