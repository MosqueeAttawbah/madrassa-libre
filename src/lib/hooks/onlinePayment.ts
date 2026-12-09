import { Browser } from '@capacitor/browser'
import { Capacitor } from '@capacitor/core'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import useSWR, { useSWRConfig } from 'swr'
import { api } from '../api'
import type { DemandeEcheancier } from '../echeancier'
import type { FournisseurEnLigne } from '../types'
import { useSession } from './session'

const CLE = 'madrassa.paiement_en_cours'
const revalider = (k: unknown) => Array.isArray(k) && ['balance', 'balances', 'payments', 'online-payments'].includes(k[0] as string)

/** Historique des paiements en ligne de la famille (statut EN_ATTENTE / PAYE / ECHEC). */
export function useOnlinePayments() {
  const me = useSession()
  return useSWR(me.family_id ? ['online-payments', me.family_id] : null, () => api.listOnlinePayments(me.family_id!))
}

/**
 * Paiement par carte via HelloAsso :
 *  - web : redirection vers HelloAsso, retour sur /tuition?paiement=retour&id=…
 *  - application Android : page HelloAsso dans un onglet sécurisé (Custom Tab), vérification à sa fermeture.
 * La confirmation définitive vient du serveur (webhook + vérification API HelloAsso), jamais du navigateur.
 */
export function useOnlinePayment() {
  const me = useSession()
  const { mutate } = useSWRConfig()
  const [params, setParams] = useSearchParams()
  const [etat, setEtat] = useState<'idle' | 'redirection' | 'verification' | 'paye' | 'echeancier' | 'attente' | 'annule' | 'erreur'>('idle')
  const verifEnCours = useRef(false)

  const verifier = useCallback(async (id: string) => {
    if (verifEnCours.current) return
    verifEnCours.current = true
    setEtat('verification')
    try {
      // La notification HelloAsso peut arriver avec quelques secondes de retard : jusqu'à 5 vérifications
      for (let i = 0; i < 5; i++) {
        const s = await api.verifyOnlinePayment(id).catch(() => 'EN_ATTENTE' as const)
        if (s === 'PAYE' || s === 'EN_COURS') { setEtat(s === 'PAYE' ? 'paye' : 'echeancier'); void mutate(revalider); return }
        if (s === 'ECHEC') { setEtat('erreur'); return }
        await new Promise((r) => setTimeout(r, 3000))
      }
      setEtat('attente')
      void mutate(revalider)
    } finally {
      verifEnCours.current = false
      try { sessionStorage.removeItem(CLE) } catch { /* indisponible */ }
    }
  }, [mutate])

  // Retour de HelloAsso (version web)
  useEffect(() => {
    const retour = params.get('paiement')
    const id = params.get('id')
    if (!retour) return
    setParams({}, { replace: true })
    if (retour === 'retour' && id) void verifier(id)
    else setEtat(retour === 'annule' ? 'annule' : 'erreur')
  }, [params, setParams, verifier])

  // Fermeture de l'onglet de paiement (application Android)
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return
    const h = Browser.addListener('browserFinished', () => {
      let id: string | null = null
      try { id = sessionStorage.getItem(CLE) } catch { /* indisponible */ }
      if (id) void verifier(id)
    })
    return () => { void h.then((x) => x.remove()) }
  }, [verifier])

  const payer = useCallback(async (demande: DemandeEcheancier, fournisseur: FournisseurEnLigne = 'helloasso') => {
    if (!me.family_id) return
    setEtat('redirection')
    const { redirectUrl, paiement_id } = await api.startOnlinePayment(me.family_id, demande, fournisseur)
    if (redirectUrl.startsWith('demo:')) { setEtat(demande.nb_mois > 1 ? 'echeancier' : 'paye'); void mutate(revalider); return }   // mode démo
    try { sessionStorage.setItem(CLE, paiement_id) } catch { /* indisponible */ }
    if (Capacitor.isNativePlatform()) await Browser.open({ url: redirectUrl, presentationStyle: 'popover' })
    else window.location.assign(redirectUrl)
  }, [me.family_id, mutate])

  return { etat, setEtat, payer }
}
