import { TriangleAlert } from 'lucide-react'
import type { ReactNode } from 'react'
import { Button } from './Button'

/** Alerte de qualité des données (ex. élèves sans fiche famille), avec action « Voir ». */
export function DataAlert({ title, children, actionLabel, onAction }: {
  title: string
  children?: ReactNode
  actionLabel?: string
  onAction?: () => void
}) {
  return (
    <div role="status" className="flex flex-col gap-3 rounded-2xl bg-warning-soft p-4 sm:flex-row sm:items-center">
      <TriangleAlert aria-hidden size={22} className="shrink-0 text-warning" />
      <div className="min-w-0 flex-1 text-sm">
        <div className="font-semibold text-warning">{title}</div>
        {children && <div className="mt-0.5 text-ink">{children}</div>}
      </div>
      {actionLabel && onAction && <Button variant="secondary" size="sm" onClick={onAction}>{actionLabel}</Button>}
    </div>
  )
}
