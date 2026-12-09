import { addDays, format, subDays } from 'date-fns'
import type { Creneau, Groupe, PeriodeVacances } from './types'

/*
 * Séances de la madrassa : hors vacances, le samedi et le mercredi (matin et après-midi). Pendant les vacances,
 * seuls les jours cochés par la direction ont cours. Le jour même reste toujours possible : sans précision du
 * calendrier, l'application prend en compte le jour où l'appel est fait.
 * Grands le matin et petits l'après-midi le samedi et pendant les vacances ; l'inverse le mercredi.
 */

const iso = (d: Date) => format(d, 'yyyy-MM-dd')
const jourDe = (date: string) => new Date(`${date}T12:00:00`).getDay()
export const aujourdhui = () => iso(new Date())

export const periodeDe = (date: string, vacances: PeriodeVacances[]) => vacances.find((v) => date >= v.debut && date <= v.fin)

export function estJourDeCours(date: string, vacances: PeriodeVacances[]): boolean {
  const p = periodeDe(date, vacances)
  if (p) return p.jours.includes(date)
  const j = jourDe(date)
  return j === 6 || j === 3
}

/** Jour de cours précédent (au plus 120 jours en arrière). */
export function jourPrecedent(date: string, vacances: PeriodeVacances[]): string | null {
  let d = new Date(`${date}T12:00:00`)
  for (let i = 0; i < 120; i++) {
    d = subDays(d, 1)
    if (estJourDeCours(iso(d), vacances)) return iso(d)
  }
  return null
}

/** Jour de cours suivant, sans dépasser aujourd'hui (qui est toujours accepté). */
export function jourSuivant(date: string, vacances: PeriodeVacances[]): string | null {
  const fin = aujourdhui()
  let d = new Date(`${date}T12:00:00`)
  for (let i = 0; i < 120; i++) {
    d = addDays(d, 1)
    const x = iso(d)
    if (x > fin) return null
    if (x === fin || estJourDeCours(x, vacances)) return x
  }
  return null
}

/** Demi-journée proposée pour une classe un jour donné, d'après son groupe (sinon l'heure). */
export function creneauParDefaut(date: string, groupe: Groupe | null | undefined, vacances: PeriodeVacances[], now = new Date()): Creneau {
  if (groupe) {
    const mercrediNormal = jourDe(date) === 3 && !periodeDe(date, vacances)
    const matin: Groupe = mercrediNormal ? 'PETITS' : 'GRANDS'
    return groupe === matin ? 'MATIN' : 'APRES_MIDI'
  }
  return date === iso(now) && now.getHours() >= 13 ? 'APRES_MIDI' : 'MATIN'
}

export const libelleCreneau = (c: Creneau) => (c === 'MATIN' ? 'Matin' : 'Après-midi')
export const libelleGroupe = (g: Groupe | null | undefined) => (g === 'GRANDS' ? 'Grands' : g === 'PETITS' ? 'Petits' : null)

/**
 * Proposition pour de nouvelles vacances (zone B) : cours le samedi (1er jour des vacances) puis du lundi au jeudi
 * de la 1re semaine ; ni le dimanche, ni à partir du vendredi de la 1re semaine. La direction ajuste ensuite jour par jour.
 */
export function joursProposes(debut: string, fin: string): string[] {
  const out: string[] = []
  let d = new Date(`${debut}T12:00:00`)
  for (let i = 0; i < 7; i++, d = addDays(d, 1)) {
    const x = iso(d)
    if (x > fin) break
    if (d.getDay() === 5) break   // vendredi de la 1re semaine : plus de cours jusqu'à la fin des vacances
    if (d.getDay() === 0) continue   // pas de cours le dimanche
    out.push(x)
  }
  return out
}

/** Tous les jours d'une période (pour la cocher jour par jour). */
export function joursDe(debut: string, fin: string): string[] {
  const out: string[] = []
  for (let d = new Date(`${debut}T12:00:00`); iso(d) <= fin && out.length < 130; d = addDays(d, 1)) out.push(iso(d))
  return out
}
