/** Mode démo : données fictives de /lib/mocks, aucune connexion Supabase. */
export const USE_MOCKS = import.meta.env.VITE_USE_MOCKS === 'true'

/**
 * Notifications push : à activer UNIQUEMENT quand android/app/google-services.json est présent
 * (sans lui, l'enregistrement Firebase fait planter l'application Android).
 */
export const PUSH_ENABLED = import.meta.env.VITE_PUSH_ENABLED === 'true'

/** Relances groupées par serveur (Brevo, payant). Désactivées : l'association relance depuis le téléphone du secrétariat. */
export const RELANCES_GROUPEES = import.meta.env.VITE_RELANCES_GROUPEES === 'true'

/** Sélecteur de rôle du prototype (désactivable). Uniquement actif en mode démo. */
export const ENABLE_ROLE_SWITCHER = USE_MOCKS && import.meta.env.VITE_ENABLE_ROLE_SWITCHER !== 'false'
