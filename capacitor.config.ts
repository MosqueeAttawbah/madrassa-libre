import type { CapacitorConfig } from '@capacitor/cli'
import { existsSync, readFileSync } from 'node:fs'

// Version marque blanche : identifiant et nom propres à la structure (variables d'environnement ou fichier .env)
const lireEnv = (cle: string): string | undefined => {
  if (process.env[cle]) return process.env[cle]!.trim()
  if (!existsSync('.env')) return undefined
  const ligne = readFileSync('.env', 'utf-8').split(/?
/).find((l) => l.trim().startsWith(`${cle}=`))
  return ligne?.slice(ligne.indexOf('=') + 1).trim().replace(/^["']|["']$/g, '') || undefined
}

// L'APK embarque le build web (dist) dans une WebView native plein écran :
// aucune barre d'adresse, splash aux couleurs de l'école, barre d'état superposée (zones sûres gérées en CSS).
const config: CapacitorConfig = {
  appId: lireEnv('VITE_ANDROID_ID') || 'fr.madrassa.gestion',
  appName: lireEnv('VITE_NOM_APPLI') || 'Madrassa',
  webDir: 'dist',
  android: { allowMixedContent: false, backgroundColor: '#0F5C4A' },
  plugins: {
    SplashScreen: { launchShowDuration: 800, launchAutoHide: false, backgroundColor: '#0F5C4A', androidScaleType: 'CENTER_CROP' },
    StatusBar: { style: 'DARK', overlaysWebView: true },
    // Mises à jour de l'interface téléchargées depuis le site (voir src/lib/native/update.ts), sans service externe
    // statsUrl / channelUrl vides : aucune donnée (identifiant d'appareil, version…) envoyée aux serveurs Capgo (RGPD)
    CapacitorUpdater: { autoUpdate: false, statsUrl: '', channelUrl: '' },
  },
}

export default config
