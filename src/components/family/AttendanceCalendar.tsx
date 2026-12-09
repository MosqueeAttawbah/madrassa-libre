import { addMonths, eachDayOfInterval, endOfMonth, endOfWeek, format, isSameMonth, isToday, startOfMonth, startOfWeek } from 'date-fns'
import { fr } from 'date-fns/locale'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useState } from 'react'
import { t } from '../../lib/i18n'
import type { AttendanceRecord, StatutPresence } from '../../lib/types'

const COULEUR: Record<StatutPresence, string> = {
  PRESENT: 'bg-success text-white',
  RETARD: 'bg-warning text-white',
  ABSENT_JUSTIFIE: 'bg-info text-white',
  ABSENT_NON_JUSTIFIE: 'bg-danger text-white',
}
const JOURS = ['L', 'M', 'M', 'J', 'V', 'S', 'D']

/** Calendrier mensuel coloré des présences d'un enfant. */
export function AttendanceCalendar({ records }: { records: AttendanceRecord[] }) {
  const [mois, setMois] = useState(() => startOfMonth(new Date()))
  const parJour = new Map(records.map((r) => [r.date_seance, r]))
  const jours = eachDayOfInterval({
    start: startOfWeek(startOfMonth(mois), { weekStartsOn: 1 }),
    end: endOfWeek(endOfMonth(mois), { weekStartsOn: 1 }),
  })

  return (
    <div>
      <div className="mb-3 flex items-center justify-between">
        <button onClick={() => setMois((m) => addMonths(m, -1))} aria-label="Mois précédent"
          className="pressable grid h-11 w-11 place-items-center rounded-full hover:bg-surface-2"><ChevronLeft aria-hidden className="rtl:rotate-180" /></button>
        <h3 className="font-semibold capitalize">{format(mois, 'MMMM yyyy', { locale: fr })}</h3>
        <button onClick={() => setMois((m) => addMonths(m, 1))} aria-label="Mois suivant" disabled={isSameMonth(mois, new Date())}
          className="pressable grid h-11 w-11 place-items-center rounded-full hover:bg-surface-2 disabled:opacity-30"><ChevronRight aria-hidden className="rtl:rotate-180" /></button>
      </div>
      <div className="grid grid-cols-7 gap-1 text-center text-xs" role="grid">
        {JOURS.map((j, i) => <div key={i} className="pb-1 font-medium text-muted" role="columnheader">{j}</div>)}
        {jours.map((d) => {
          const key = format(d, 'yyyy-MM-dd')
          const r = parJour.get(key)
          const dansMois = isSameMonth(d, mois)
          return (
            <div key={key} role="gridcell"
              aria-label={`${format(d, 'EEEE d MMMM', { locale: fr })}${r ? ` : ${t(`status.${r.statut}`)}` : ''}`}
              className={`grid aspect-square place-items-center rounded-xl text-sm tabular-nums ${
                r ? COULEUR[r.statut] : dansMois ? 'text-ink' : 'text-muted/40'} ${isToday(d) ? 'ring-2 ring-accent' : ''}`}>
              {format(d, 'd')}
            </div>
          )
        })}
      </div>
      <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
        {(Object.keys(COULEUR) as StatutPresence[]).map((s) => (
          <li key={s} className="inline-flex items-center gap-1.5"><span className={`h-3 w-3 rounded-full ${COULEUR[s].split(' ')[0]}`} />{t(`status.${s}`)}</li>
        ))}
      </ul>
    </div>
  )
}
