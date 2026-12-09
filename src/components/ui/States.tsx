import type { LucideIcon } from 'lucide-react'
import { AlertTriangle, Inbox, RotateCw, WifiOff } from 'lucide-react'
import type { ReactNode } from 'react'
import { t } from '../../lib/i18n'
import { useOnline } from '../../lib/offline/rollCallQueue'
import { Button } from './Button'

export function EmptyState({ icon: Icon = Inbox, title, children }: { icon?: LucideIcon; title: string; children?: ReactNode }) {
  return (
    <div className="motif flex flex-col items-center gap-3 rounded-2xl bg-surface px-6 py-10 text-center ring-1 ring-line">
      <span className="grid h-14 w-14 place-items-center rounded-full bg-primary-soft text-primary"><Icon aria-hidden size={26} /></span>
      <p className="font-medium">{title}</p>
      {children}
    </div>
  )
}

export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const online = useOnline()
  const Icon = online ? AlertTriangle : WifiOff
  return (
    <div role="alert" className="flex flex-col items-center gap-3 rounded-2xl bg-danger-soft px-6 py-8 text-center">
      <Icon aria-hidden className="text-danger" size={28} />
      <p className="text-sm">{online ? ((error as Error)?.message || t('common.error')) : t('common.offline')}</p>
      {onRetry && <Button variant="secondary" onClick={onRetry}><RotateCw aria-hidden size={16} />{t('common.retry')}</Button>}
    </div>
  )
}

export function Skeleton({ className = '' }: { className?: string }) {
  return <div aria-hidden className={`skeleton ${className}`} />
}

export function ListSkeleton({ rows = 5, height = 'h-16' }: { rows?: number; height?: string }) {
  return (
    <div role="status" aria-label={t('common.loading')} className="space-y-2">
      {Array.from({ length: rows }, (_, i) => <Skeleton key={i} className={`${height} w-full`} />)}
    </div>
  )
}

/**
 * Gère les états chargement / erreur / vide d'une vue SWR de façon uniforme.
 * Les données en cache restent affichées pendant une revalidation ou hors ligne.
 */
export function Async<T>({ data, error, isLoading, onRetry, isEmpty, empty, skeleton, children }: {
  data: T | undefined
  error: unknown
  isLoading: boolean
  onRetry?: () => void
  isEmpty?: (d: T) => boolean
  empty?: ReactNode
  skeleton?: ReactNode
  children: (d: T) => ReactNode
}) {
  if (data === undefined) {
    if (error) return <ErrorState error={error} onRetry={onRetry} />
    if (isLoading || !error) return <>{skeleton ?? <ListSkeleton />}</>
  }
  if (data !== undefined && isEmpty?.(data)) return <>{empty}</>
  return <>{children(data as T)}</>
}
