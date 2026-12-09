import { App } from '@capacitor/app'
import { Capacitor } from '@capacitor/core'

/**
 * Pile des éléments « fermables » (bottom sheets, dialogues).
 * Bouton retour Android : ferme le dernier élément ouvert, sinon revient en arrière, sinon quitte l'application.
 */
const closers: (() => void)[] = []

export function pushCloser(close: () => void): () => void {
  closers.push(close)
  return () => {
    const i = closers.lastIndexOf(close)
    if (i >= 0) closers.splice(i, 1)
  }
}

export function installBackButton(navigateBack: () => boolean) {
  if (!Capacitor.isNativePlatform()) return
  void App.addListener('backButton', () => {
    const close = closers.pop()
    if (close) return close()
    if (!navigateBack()) void App.exitApp()
  })
}
