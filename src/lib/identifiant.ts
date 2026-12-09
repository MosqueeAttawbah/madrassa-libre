/**
 * Identifiants de connexion : une famille sans e-mail se connecte avec son code (ex. « F012 »).
 * Côté Supabase, ce code correspond à l'adresse technique f012@madrassa.invalid (domaine réservé, jamais routé).
 * Même règle que dans supabase/functions/creer-compte.
 */
export const DOMAINE_TECHNIQUE = 'madrassa.invalid'

export const identifiantVersEmail = (saisie: string) => {
  const s = saisie.trim().toLowerCase()
  if (s.includes('@')) return s
  // Identifiant = numéro de téléphone (« 06 12 34 56 78 », « +33 6 64… ») → 0612345678
  if (/^\+?[\d\s.-]{9,}$/.test(s)) return `${s.replace(/\D/g, '').replace(/^33(?=\d{9}$)/, '0')}@${DOMAINE_TECHNIQUE}`
  return `${s}@${DOMAINE_TECHNIQUE}`
}

export const emailVersIdentifiant = (email: string | null) =>
  !email ? null : email.endsWith(`@${DOMAINE_TECHNIQUE}`) ? email.split('@')[0]!.toUpperCase() : email

/** Mot de passe provisoire lisible (sans caractères ambigus 0/O, 1/l/I), 10 caractères. */
export function motDePasseProvisoire(): string {
  const alphabet = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789'
  const bytes = new Uint32Array(10)
  crypto.getRandomValues(bytes)
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('')
}
