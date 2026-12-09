import { App } from '@capacitor/app'
import { Capacitor } from '@capacitor/core'
import { CapacitorUpdater } from '@capgo/capacitor-updater'
import { APP_URL } from '../structure'

declare const __APP_VERSION__: string

// Paquets publiés par le site de la structure (VITE_APP_URL au build) : chaque structure met à jour sa propre appli.
const VERSION_EN_LIGNE = APP_URL ? `${APP_URL}/maj/version.json` : ''
let enCours: Promise<ResultatMaj> | null = null

/** Version de l'interface en cours d'exécution (horodatage du build, ex. 202610291305). */
export const VERSION_APPLI = __APP_VERSION__

export type ResultatMaj =
  | { etat: 'a-jour' }
  | { etat: 'prete'; version: string }      // téléchargée, appliquée au prochain démarrage (ou tout de suite en manuel)
  | { etat: 'erreur'; message: string }

/** Dernière vérification (affichée dans le compte : version, erreur éventuelle). */
export let derniereVerification: ResultatMaj | null = null

/**
 * Compare la version embarquée à celle publiée sur le site et télécharge la plus récente.
 * `appliquer` : installe tout de suite (recharge l'appli) au lieu d'attendre le prochain démarrage.
 * Les erreurs sont conservées et journalisées (29/10 : elles étaient masquées, la mise à jour échouait sans trace).
 */
export function verifierMiseAJour(appliquer = false): Promise<ResultatMaj> {
  if (enCours) return enCours
  enCours = (async (): Promise<ResultatMaj> => {
    try {
      if (!VERSION_EN_LIGNE) return { etat: 'a-jour' }   // build sans adresse de site : pas de mise à jour à distance
      const r = await fetch(VERSION_EN_LIGNE, { cache: 'no-store' })
      if (!r.ok) throw new Error(`version.json : HTTP ${r.status}`)
      const enLigne = (await r.json()) as { version: string; url: string; checksum?: string }
      if (!enLigne.version || enLigne.version <= __APP_VERSION__) return { etat: 'a-jour' }
      // Paquet déjà téléchargé lors d'une vérification précédente ?
      const { bundles } = await CapacitorUpdater.list()
      let paquet = bundles.find((b) => b.version === enLigne.version && (b.status === 'pending' || b.status === 'success'))
      if (!paquet) paquet = await CapacitorUpdater.download({ url: enLigne.url, version: enLigne.version, checksum: enLigne.checksum })
      if (appliquer) await CapacitorUpdater.set({ id: paquet.id })   // recharge immédiatement
      else await CapacitorUpdater.next({ id: paquet.id })            // au prochain démarrage : pas d'interruption en plein appel
      return { etat: 'prete', version: enLigne.version }
    } catch (e) {
      // Capgo met la vraie cause (ex. « Checksum required ») dans l'erreur d'origine : on l'affiche aussi
      const cause = (e as { data?: { message?: string } } | null)?.data?.message
      const message = (e instanceof Error ? e.message : String(e)) + (cause ? ` (${cause})` : '')
      console.warn('[mise à jour]', message)
      return { etat: 'erreur', message }
    }
  })().then((res) => { derniereVerification = res; enCours = null; return res })
  return enCours
}

/**
 * Mise à jour automatique de l'application Android (sans passer par le Play Store) : au démarrage et à chaque
 * retour dans l'application, la version la plus récente est téléchargée en arrière-plan et installée au prochain
 * démarrage. Hors ligne, l'application continue avec la version déjà installée.
 */
export function miseAJourAutomatique() {
  if (!Capacitor.isNativePlatform()) return
  // Indique que cette version démarre correctement (sinon le module revient à la précédente)
  void CapacitorUpdater.notifyAppReady().catch(() => undefined)
  void verifierMiseAJour()
  void App.addListener('resume', () => void verifierMiseAJour())
}
