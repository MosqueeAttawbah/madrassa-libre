import { createHash } from 'node:crypto'
import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { defineConfig, loadEnv, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { zipSync } from 'fflate'

/** Version du build (horodatage) : l'application Android compare la sienne à celle publiée en ligne. */
const VERSION = new Date().toISOString().replace(/\D/g, '').slice(0, 12)

/**
 * Réglages propres à chaque structure, connus au moment du build (variables d'environnement Vercel ou fichier .env).
 * Rien de propre à une structure n'est écrit dans le code : voir docs/INSTALLER_SA_STRUCTURE.md.
 *  - VITE_APP_URL     adresse du site (à défaut : domaine de production Vercel) ; sert aux mises à jour de l'APK
 *  - VITE_NOM_APPLI   nom de l'application (onglet, écran d'accueil du téléphone) ; défaut « Madrassa »
 */
const env = { ...loadEnv(process.env.NODE_ENV === 'production' ? 'production' : 'development', process.cwd(), ''), ...process.env }
const APP_URL = (env.VITE_APP_URL || (env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${env.VERCEL_PROJECT_PRODUCTION_URL}` : '')).replace(/\/+$/, '')
const NOM_APPLI = (env.VITE_NOM_APPLI || 'Madrassa').trim()
const echapper = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;')

/** Nom de l'application dans le manifeste PWA (copié de public/ tel quel). */
function ecrireManifeste(dist: string) {
  const chemin = join(dist, 'manifest.json')
  try {
    const m = JSON.parse(readFileSync(chemin, 'utf-8'))
    m.name = `${NOM_APPLI} — Gestion`; m.short_name = NOM_APPLI
    writeFileSync(chemin, JSON.stringify(m, null, 2))
  } catch { /* pas de manifeste */ }
}

/** Nom de l'application dans index.html. */
function nomAppli(): Plugin {
  return {
    name: 'nom-appli',
    transformIndexHtml: (html) => html.replace(/__NOM_APPLI__/g, echapper(NOM_APPLI)),
  }
}

/**
 * Mise à jour automatique de l'application Android : à chaque build, le site est aussi empaqueté dans
 * dist/maj/app-<version>.zip, annoncé par dist/maj/version.json. L'application le télécharge et l'installe
 * au prochain démarrage (aucune nouvelle version Play Store nécessaire pour les changements de l'interface).
 */
function paquetMiseAJour(): Plugin {
  let sortie = 'dist'
  return {
    name: 'paquet-mise-a-jour',
    apply: 'build',
    configResolved(c) { sortie = c.build.outDir },
    closeBundle() {
      const dist = sortie
      ecrireManifeste(dist)
      // Pages publiques (confidentialité, notice RGPD) : de quoi lire les infos publiques de la structure.
      // Valeurs publiques par nature (déjà présentes dans l'application) ; jamais la clé de service.
      const cle = env.VITE_SUPABASE_ANON_KEY ?? ''
      const role = (() => { try { return JSON.parse(Buffer.from(cle.split('.')[1] ?? '', 'base64url').toString()).role } catch { return '' } })()
      if (cle.startsWith('sb_secret') || role === 'service_role') throw new Error('VITE_SUPABASE_ANON_KEY est une clé SECRÈTE : mettez la clé publique (anon).')
      writeFileSync(join(dist, 'structure-config.json'), JSON.stringify({ supabaseUrl: env.VITE_SUPABASE_URL ?? '', anonKey: env.VITE_SUPABASE_ANON_KEY ?? '' }))
      // Sans adresse du site, pas de mise à jour automatique de l'APK (build local de test)
      if (!APP_URL) { console.warn("VITE_APP_URL absent : paquet de mise à jour de l'APK non généré."); return }
      const fichiers: Record<string, Uint8Array> = {}
      const parcourir = (dossier: string) => {
        for (const nom of readdirSync(dossier)) {
          const chemin = join(dossier, nom)
          if (statSync(chemin).isDirectory()) { if (relative(dist, chemin) !== 'maj') parcourir(chemin) }
          // L'APK téléchargeable depuis le site (madrassa.apk) n'a rien à faire dans la mise à jour de l'appli
          else if (!nom.endsWith('.apk')) fichiers[relative(dist, chemin).replace(/\\/g, '/')] = new Uint8Array(readFileSync(chemin))
        }
      }
      parcourir(dist)
      mkdirSync(join(dist, 'maj'), { recursive: true })
      const zip = zipSync(fichiers, { level: 9 })
      writeFileSync(join(dist, 'maj', `app-${VERSION}.zip`), zip)
      // SHA-256 du paquet : obligatoire pour Capgo 8.5x (sinon « Failed to download from … » / Checksum required)
      const checksum = createHash('sha256').update(zip).digest('hex')
      writeFileSync(join(dist, 'maj', 'version.json'), JSON.stringify({ version: VERSION, url: `${APP_URL}/maj/app-${VERSION}.zip`, checksum }))
    },
  }
}

export default defineConfig({
  define: { __APP_VERSION__: JSON.stringify(VERSION), __APP_URL__: JSON.stringify(APP_URL), __NOM_APPLI__: JSON.stringify(NOM_APPLI) },
  plugins: [react(), tailwindcss(), nomAppli(), paquetMiseAJour()],
})
