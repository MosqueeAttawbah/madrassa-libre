import { Capacitor } from '@capacitor/core'
import { SplashScreen } from '@capacitor/splash-screen'
import { StatusBar, Style } from '@capacitor/status-bar'

const isNative = Capacitor.isNativePlatform()

/** Barre d'état transparente au-dessus de la WebView ; texte clair/foncé selon le thème. */
export async function initNative() {
  if (!isNative) return
  const dark = window.matchMedia('(prefers-color-scheme: dark)')
  const apply = () => StatusBar.setStyle({ style: dark.matches ? Style.Dark : Style.Light }).catch(() => undefined)
  await StatusBar.setOverlaysWebView({ overlay: true }).catch(() => undefined)
  await apply()
  dark.addEventListener('change', () => void apply())
}

/** Masque le splash une fois l'interface prête : pas de flash blanc au démarrage. */
export function hideSplash() {
  if (isNative) void SplashScreen.hide({ fadeOutDuration: 200 }).catch(() => undefined)
}
