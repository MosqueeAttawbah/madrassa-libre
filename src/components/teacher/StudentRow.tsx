import { Check, Clock, DoorOpen, MessageSquareText, TriangleAlert, X } from 'lucide-react'
import { useRef, useState, type PointerEvent } from 'react'
import { genreClass } from '../../lib/genre'
import { t } from '../../lib/i18n'
import { haptic } from '../../lib/native/haptics'
import type { RosterEntry } from '../../lib/types'
import { ImportantInfoIcon } from '../shared/ImportantInfo'
import { Avatar } from '../ui/Badge'
import { AttendanceToggle } from './AttendanceToggle'
import { MissingPhoneBadge } from './MissingPhone'
import { codeOf, type Code, type Mark } from './types'

const SEUIL = 72

/** Ligne d'appel : balayage → présent, ← absent ; toggle P/A/R ; appui sur le nom → fiche élève. */
export function StudentRow({ student, mark, onMark, onOpen, onToggleExcused, onMissingPhone, ecart, onEcart, parti }: {
  student: RosterEntry
  mark: Mark | undefined
  onMark: (code: Code) => void
  onOpen: () => void
  onToggleExcused: () => void
  onMissingPhone?: () => void                 // « ! » : aucun numéro pour les parents
  ecart?: { explique: boolean; label: string } | null   // présence différente de l'appel d'un collègue
  onEcart?: () => void
  parti?: string | null                        // « Parti à 10h40 (récupéré par un parent) »
}) {
  const code = codeOf(mark?.statut)
  const [dx, setDx] = useState(0)
  const start = useRef<{ x: number; y: number } | null>(null)
  const axe = useRef<'h' | 'v' | null>(null)
  const armed = useRef(false)

  const down = (e: PointerEvent) => {
    if (e.pointerType === 'mouse') return
    start.current = { x: e.clientX, y: e.clientY }
    axe.current = null
  }
  const move = (e: PointerEvent) => {
    if (!start.current) return
    const ddx = e.clientX - start.current.x
    const ddy = e.clientY - start.current.y
    if (!axe.current) {
      if (Math.abs(ddx) > 10 && Math.abs(ddx) > Math.abs(ddy)) axe.current = 'h'
      else if (Math.abs(ddy) > 10) axe.current = 'v'
    }
    if (axe.current !== 'h') return
    const v = Math.max(-120, Math.min(120, ddx))
    const passe = Math.abs(v) >= SEUIL
    if (passe !== armed.current) { armed.current = passe; if (passe) haptic.tap() }
    setDx(v)
  }
  const up = () => {
    if (parti) { start.current = null; setDx(0); return }
    if (dx >= SEUIL) onMark('P')
    else if (dx <= -SEUIL) onMark('A')
    start.current = null; armed.current = false
    setDx(0)
  }

  const nom = `${student.prenom} ${student.nom}`
  return (
    <li className="relative overflow-hidden rounded-2xl">
      {/* Fond révélé par le balayage */}
      <div aria-hidden className={`absolute inset-0 flex items-center justify-between px-6 text-white ${dx > 0 ? 'bg-success' : dx < 0 ? 'bg-danger' : ''}`}>
        <Check size={26} className={dx >= SEUIL ? 'scale-125 transition-transform' : 'opacity-70'} />
        <X size={26} className={dx <= -SEUIL ? 'scale-125 transition-transform' : 'opacity-70'} />
      </div>

      <div onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
        style={{ transform: `translateX(${dx}px)`, touchAction: 'pan-y' }}
        className={`relative bg-surface ring-1 ring-line ${dx === 0 ? 'transition-transform duration-200' : ''} rounded-2xl`}>
        <div className="flex items-center gap-3 p-3">
          <button type="button" onClick={onOpen} className="flex min-h-11 min-w-0 flex-1 items-center gap-3 text-start">
            <Avatar prenom={student.prenom} nom={student.nom} size={40} />
            <span className="min-w-0">
              <span className={`block break-words font-semibold leading-tight ${genreClass(student.genre)}`}>{nom} <ImportantInfoIcon texte={student.infos_importantes} /></span>
              <span className="flex items-center gap-2 text-xs text-muted">
                {code === 'R' && mark?.minutes_retard && (
                  <span className="inline-flex items-center gap-0.5 text-warning"><Clock aria-hidden size={12} />{t('teacher.lateMinutes', { n: mark.minutes_retard })}</span>
                )}
                {mark?.remarque && <span className="inline-flex items-center gap-0.5 truncate"><MessageSquareText aria-hidden size={12} />{mark.remarque}</span>}
              </span>
            </span>
          </button>
          {onMissingPhone && <MissingPhoneBadge onClick={onMissingPhone} />}
          {parti
            ? <span className="inline-flex max-w-36 items-center gap-1 rounded-xl bg-surface-2 px-2 py-1.5 text-xs font-medium text-muted"><DoorOpen aria-hidden size={16} className="shrink-0" />{parti}</span>
            : <AttendanceToggle value={code} onChange={onMark} studentName={nom} />}
        </div>
        {ecart && (
          <button type="button" onClick={onEcart}
            className={`flex w-full items-center gap-2 border-t border-line px-3 py-2 text-start text-sm font-medium ${ecart.explique ? 'text-info' : 'bg-danger-soft text-danger'}`}>
            <TriangleAlert aria-hidden size={16} className="shrink-0" />{ecart.label}
          </button>
        )}
        {code === 'A' && (
          <div className="flex items-center border-t border-line px-3 py-2">
            <button type="button" role="switch" aria-checked={mark?.statut === 'ABSENT_JUSTIFIE'} onClick={onToggleExcused}
              className={`pressable min-h-9 rounded-full px-3 text-sm font-medium ${
                mark?.statut === 'ABSENT_JUSTIFIE' ? 'bg-info text-white' : 'bg-surface-2 text-muted'}`}>
              {mark?.statut === 'ABSENT_JUSTIFIE' ? `✓ ${t('teacher.excused')}` : t('teacher.unexcused')}
            </button>
          </div>
        )}
      </div>
    </li>
  )
}
