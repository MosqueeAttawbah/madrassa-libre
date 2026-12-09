import type { StatutPresence } from '../../lib/types'
import type { Choix } from './EcartSheet'

export type Code = 'P' | 'A' | 'R'
export interface Mark {
  statut: StatutPresence
  remarque: string
  minutes_retard: number | null
  motif?: Choix | null          // explication d'un écart avec l'appel d'un collègue
}

export const codeOf = (s?: StatutPresence): Code | null =>
  s === 'PRESENT' ? 'P' : s === 'RETARD' ? 'R' : s ? 'A' : null

export const estPresent = (s?: StatutPresence) => s === 'PRESENT' || s === 'RETARD'
