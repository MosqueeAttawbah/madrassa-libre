import { addDays, format, isToday, setHours, setMinutes } from 'date-fns'
import { fr } from 'date-fns/locale'
import type { Classe } from './types'

type Horaire = Pick<Classe, 'jour_semaine' | 'heure_debut' | 'heure_fin' | 'creneau_defaut'>

/** Prochaine séance (aujourd'hui inclus tant que la séance n'est pas terminée). */
export function nextSession(c: Horaire, now = new Date()): Date | null {
  if (c.jour_semaine === null || !c.heure_debut) return null
  const [h, m] = c.heure_debut.split(':').map(Number) as [number, number]
  const [hf, mf] = (c.heure_fin ?? c.heure_debut).split(':').map(Number) as [number, number]
  for (let i = 0; i < 8; i++) {
    const d = addDays(now, i)
    if (d.getDay() !== c.jour_semaine) continue
    const fin = setMinutes(setHours(d, hf), mf)
    if (i === 0 && fin < now) continue
    return setMinutes(setHours(d, h), m)
  }
  return null
}

export const hasSessionToday = (c: Horaire, now = new Date()) => c.jour_semaine === now.getDay()

export function formatSlot(c: Horaire): string {
  const d = nextSession(c)
  if (!d) return c.creneau_defaut ?? '—'
  const heure = format(d, "HH'h'mm", { locale: fr })
  return isToday(d) ? `Aujourd'hui ${heure}` : `${format(d, 'EEE d MMM', { locale: fr })} ${heure}`
}
