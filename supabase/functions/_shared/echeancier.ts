// Échéancier de paiement — MÊME CODE que src/lib/echeancier.ts (aperçu dans l'application ; le serveur fait foi).
//
// Règles (décidées par l'association) :
//  - la famille choisit soit le MONTANT TOTAL, soit le MONTANT PAR MOIS ;
//  - la DURÉE : 1 à 12 mois (= nombre de prélèvements) ;
//  - la DATE de la 2e échéance (les suivantes tombent le même jour des mois suivants) ;
//    contrainte HelloAsso : la 1re échéance est toujours prélevée immédiatement, au moment du paiement ;
//  - montant libre (29/10) : aucun plafond lié au solde dû, un excédent est enregistré comme avoir ;
//  - chaque échéance ≥ 1 € ; somme des échéances = total EXACT au centime (reliquat sur la 1re).

export interface Echeance { date: string; montant_cents: number }
export type ModeMontant = 'total' | 'mensuel'

export const MAX_MOIS = 12
export const MIN_ECHEANCE = 100          // 1 € minimum par prélèvement
export const DELAI_MAX_JOURS = 60        // 2e échéance au plus tard 60 jours après le paiement

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const jour = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate())
const parse = (s: string) => { const [y, m, d] = s.split('-').map(Number); return new Date(y!, m! - 1, d!) }

/** Même jour (plafonné au 27 : HelloAsso refuse toute échéance après le 27 du mois) k mois après la date donnée. */
export const JOUR_MAX = 27
function plusMois(d: Date, k: number): Date {
  return new Date(d.getFullYear(), d.getMonth() + k, Math.min(d.getDate(), JOUR_MAX))
}

/** Bornes de la date de la 2e échéance : de demain à J+60. */
export function bornesDateSuivante(aujourdhui = new Date()): { min: string; max: string } {
  const a = jour(aujourdhui)
  return { min: iso(new Date(a.getFullYear(), a.getMonth(), a.getDate() + 1)), max: iso(new Date(a.getFullYear(), a.getMonth(), a.getDate() + DELAI_MAX_JOURS)) }
}

/** Date par défaut de la 2e échéance : même jour le mois prochain (≤ 27). */
export const dateSuivanteParDefaut = (aujourdhui = new Date()) => iso(plusMois(jour(aujourdhui), 1))

export interface DemandeEcheancier {
  mode: ModeMontant
  montant_cents: number        // total (mode « total ») ou montant de CHAQUE mois (mode « mensuel »)
  nb_mois: number
  date_suivante?: string       // AAAA-MM-JJ, obligatoire si nb_mois > 1
}

/** Calcule et VALIDE l'échéancier. Lève une erreur lisible si une règle n'est pas respectée. */
export function calculerEcheancier(d: DemandeEcheancier, _soldeCents: number, aujourdhui = new Date()): { total_cents: number; echeances: Echeance[] } {
  const n = d.nb_mois
  if (!Number.isInteger(n) || n < 1 || n > MAX_MOIS) throw new Error(`Durée : de 1 à ${MAX_MOIS} mois.`)
  if (!Number.isInteger(d.montant_cents) || d.montant_cents < MIN_ECHEANCE) throw new Error('Montant minimum : 1 €.')
  const total = d.mode === 'mensuel' ? d.montant_cents * n : d.montant_cents
  if (Math.floor(total / n) < MIN_ECHEANCE) throw new Error('Chaque échéance doit être d’au moins 1 €.')

  const a = jour(aujourdhui)
  let suivante: Date | null = null
  if (n > 1) {
    if (!d.date_suivante || !/^\d{4}-\d{2}-\d{2}$/.test(d.date_suivante)) throw new Error('Choisissez la date de la 2e échéance.')
    suivante = parse(d.date_suivante)
    const { min, max } = bornesDateSuivante(aujourdhui)
    if (iso(suivante) < min || iso(suivante) > max) throw new Error('La 2e échéance doit tomber entre demain et dans 60 jours.')
    if (suivante.getDate() > JOUR_MAX) throw new Error('HelloAsso n’accepte pas de prélèvement après le 27 du mois : choisissez un jour entre le 1er et le 27.')
  }
  const base = Math.floor(total / n)
  const reste = total - base * n
  const echeances = Array.from({ length: n }, (_, i): Echeance => ({
    // 1re : aujourd'hui ; 2e : exactement la date choisie ; suivantes : même jour (≤ 27) des mois suivants
    date: iso(i === 0 ? a : i === 1 ? suivante! : plusMois(suivante!, i - 1)),
    montant_cents: base + (i === 0 ? reste : 0),
  }))
  return { total_cents: total, echeances }
}
