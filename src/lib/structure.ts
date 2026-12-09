/**
 * Réglages propres à la structure, fixés au moment du build (variables d'environnement, voir vite.config.ts).
 * Le reste (nom de l'école, association, adresse, contact, logos, règlement) se règle dans l'application :
 * Administration → Structure (table parametres).
 */
declare const __APP_URL__: string
declare const __NOM_APPLI__: string

/** Adresse du site (sans « / » final) ; vide en build local de test. */
export const APP_URL: string = __APP_URL__

/** Nom de l'application (onglet, écran d'accueil du téléphone). */
export const NOM_APPLI: string = __NOM_APPLI__

/** Identifiant de l'application Android (unique par structure sur le Play Store). */
export const ANDROID_ID: string = (import.meta.env.VITE_ANDROID_ID as string | undefined) || 'fr.madrassa.gestion'

/**
 * Téléchargement direct de l'APK : par défaut celle publiée dans le Supabase de la structure par l'action GitHub
 * « Application Android (APK) » ; VITE_LIEN_APK pour une autre adresse.
 */
const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.replace(/\/+$/, '')
export const LIEN_APK: string = (import.meta.env.VITE_LIEN_APK as string | undefined)
  || (SUPABASE_URL ? `${SUPABASE_URL}/storage/v1/object/public/structure/madrassa.apk` : `${APP_URL || window.location.origin}/madrassa.apk`)

/** Signature des messages : nom de l'école tel que réglé dans l'application. */
export const signature = (nom: string | null | undefined) => `— ${nom?.trim() || NOM_APPLI}`
