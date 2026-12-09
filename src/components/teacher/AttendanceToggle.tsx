import { useRef, type KeyboardEvent } from 'react'
import { t } from '../../lib/i18n'
import type { Code } from './types'

const OPTIONS: { code: Code; label: string; on: string }[] = [
  { code: 'P', label: t('status.PRESENT'), on: 'bg-success text-white ring-success' },
  { code: 'A', label: t('status.ABSENT_NON_JUSTIFIE'), on: 'bg-danger text-white ring-danger' },
  { code: 'R', label: t('status.RETARD'), on: 'bg-warning text-white ring-warning' },
]

/** Toggle 3 états Présent / Absent / Retard — radiogroup accessible (flèches du clavier). */
export function AttendanceToggle({ value, onChange, studentName }: {
  value: Code | null
  onChange: (c: Code) => void
  studentName: string
}) {
  const refs = useRef<(HTMLButtonElement | null)[]>([])
  const onKey = (e: KeyboardEvent, i: number) => {
    const d = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0
    if (!d) return
    e.preventDefault()
    const n = (i + d + OPTIONS.length) % OPTIONS.length
    refs.current[n]?.focus()
    onChange(OPTIONS[n]!.code)
  }
  return (
    <div role="radiogroup" aria-label={`Présence de ${studentName}`} className="flex shrink-0 gap-1.5">
      {OPTIONS.map((o, i) => {
        const checked = value === o.code
        return (
          <button key={o.code} ref={(el) => { refs.current[i] = el }} type="button" role="radio" aria-checked={checked}
            aria-label={o.label} tabIndex={checked || (value === null && i === 0) ? 0 : -1}
            onClick={() => onChange(o.code)} onKeyDown={(e) => onKey(e, i)}
            className={`pressable h-12 w-12 rounded-xl text-lg font-bold ring-1 transition-colors duration-150 ${
              checked ? o.on : 'bg-surface text-muted ring-line'}`}>
            {o.code}
          </button>
        )
      })}
    </div>
  )
}
