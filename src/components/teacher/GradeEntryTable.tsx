import { MessageSquarePlus } from 'lucide-react'
import { useRef, useState, type KeyboardEvent } from 'react'
import { genreClass } from '../../lib/genre'
import { t } from '../../lib/i18n'
import type { RosterEntry } from '../../lib/types'
import { inputClass } from '../ui/Field'

export const isValidGrade = (v: string, bareme: number) => {
  if (v.trim() === '') return true
  const n = Number(v.replace(',', '.'))
  return Number.isFinite(n) && n >= 0 && n <= bareme
}

/** Saisie rapide : clavier numérique, « Suivant » passe automatiquement à l'élève suivant. */
export function GradeEntryTable({ roster, bareme, values, comments, absents, onValue, onComment, onAbsent }: {
  roster: RosterEntry[]
  bareme: number
  values: Record<string, string>
  comments: Record<string, string>
  onValue: (studentId: string, v: string) => void
  onComment: (studentId: string, v: string) => void
  absents: Record<string, boolean>
  onAbsent: (studentId: string, absent: boolean) => void
}) {
  const refs = useRef<(HTMLInputElement | null)[]>([])
  const [ouvert, setOuvert] = useState<string | null>(null)

  const next = (e: KeyboardEvent<HTMLInputElement>, i: number) => {
    if (e.key !== 'Enter') return
    e.preventDefault()
    const n = refs.current[i + 1]
    if (n) { n.focus(); n.select() } else e.currentTarget.blur()
  }

  return (
    <ul className="space-y-2">
      {roster.map((s, i) => {
        const v = values[s.id] ?? ''
        const ok = isValidGrade(v, bareme)
        return (
          <li key={s.id} className="rounded-2xl bg-surface p-3 ring-1 ring-line">
            <div className="flex items-center gap-3">
              {/* Nom complet, jamais tronqué : deux élèves peuvent avoir les mêmes initiales */}
              <label htmlFor={`note-${s.id}`} className="min-w-0 flex-1 break-words leading-tight">
                <span className={`block font-semibold ${genreClass(s.genre)}`}>{s.prenom}</span>
                <span className={`block text-sm font-medium ${genreClass(s.genre) || 'text-muted'}`}>{s.nom}</span>
              </label>
              <button type="button" onClick={() => setOuvert(ouvert === s.id ? null : s.id)} aria-label={t('grades.comment')}
                className={`grid h-11 w-10 shrink-0 place-items-center rounded-xl ${comments[s.id] ? 'text-primary' : 'text-muted'}`}>
                <MessageSquarePlus aria-hidden size={20} />
              </button>
              <div className="flex shrink-0 items-center gap-1">
                <label className={`flex h-11 cursor-pointer select-none flex-col items-center justify-center rounded-xl px-1.5 text-[0.65rem] font-semibold ${absents[s.id] ? 'bg-danger-soft text-danger' : 'text-muted'}`}>
                  <input type="checkbox" checked={!!absents[s.id]} onChange={(e) => onAbsent(s.id, e.target.checked)}
                    aria-label={`${s.prenom} ${s.nom} absent(e)`} className="h-4 w-4 accent-[var(--c-danger)]" />Abs.
                </label>
                <input id={`note-${s.id}`} ref={(el) => { refs.current[i] = el }} value={absents[s.id] ? '' : v} disabled={!!absents[s.id]}
                  inputMode="decimal" enterKeyHint={i === roster.length - 1 ? 'done' : 'next'} autoComplete="off"
                  aria-invalid={!ok} aria-describedby={!ok ? `err-${s.id}` : undefined}
                  onChange={(e) => onValue(s.id, e.target.value.replace(/[^\d.,]/g, ''))} onKeyDown={(e) => next(e, i)}
                  onFocus={(e) => e.currentTarget.select()} placeholder={absents[s.id] ? 'abs' : 'non noté'}
                  className={`${inputClass} !w-20 text-center text-lg font-bold tabular-nums placeholder:text-[0.65rem] placeholder:font-normal disabled:opacity-60`} />
                <span className="text-sm text-muted">/{bareme}</span>
              </div>
            </div>
            {!ok && <p id={`err-${s.id}`} className="mt-1 text-end text-xs text-danger">{t('grades.outOfRange', { max: bareme })}</p>}
            {ouvert === s.id && (
              <input value={comments[s.id] ?? ''} onChange={(e) => onComment(s.id, e.target.value)} placeholder={t('grades.comment')}
                aria-label={`${t('grades.comment')} — ${s.prenom}`} className={`${inputClass} mt-2`} />
            )}
          </li>
        )
      })}
    </ul>
  )
}
