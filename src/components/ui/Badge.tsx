import type { ReactNode } from 'react'
import { initials } from '../../lib/format'

export type Tone = 'neutral' | 'primary' | 'success' | 'danger' | 'warning' | 'info' | 'accent'
const TONES: Record<Tone, string> = {
  neutral: 'bg-surface-2 text-muted',
  primary: 'bg-primary-soft text-primary',
  success: 'bg-success-soft text-success',
  danger: 'bg-danger-soft text-danger',
  warning: 'bg-warning-soft text-warning',
  info: 'bg-info-soft text-info',
  accent: 'bg-accent-soft text-accent-ink',
}

export function Badge({ tone = 'neutral', children, className = '' }: { tone?: Tone; children: ReactNode; className?: string }) {
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ${TONES[tone]} ${className}`}>
      {children}
    </span>
  )
}

export function Avatar({ prenom, nom, size = 40, selected }: { prenom?: string | null; nom?: string | null; size?: number; selected?: boolean }) {
  return (
    <span aria-hidden style={{ width: size, height: size, fontSize: size * 0.38 }}
      className={`grid shrink-0 place-items-center rounded-full font-bold transition-colors duration-200 ${
        selected ? 'bg-primary text-primary-ink ring-2 ring-accent ring-offset-2 ring-offset-bg' : 'bg-primary-soft text-primary'}`}>
      {initials(prenom, nom)}
    </span>
  )
}
