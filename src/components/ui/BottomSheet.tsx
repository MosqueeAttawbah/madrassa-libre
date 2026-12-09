import { useEffect, type ReactNode } from 'react'
import { Drawer } from 'vaul'
import { pushCloser } from '../../lib/native/backButton'

/** Bottom sheet (Vaul) : glisser vers le bas pour fermer ; le bouton retour Android la ferme aussi. */
export function BottomSheet({ open, onOpenChange, title, titleExtra, titleClass = '', description, children }: {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  titleExtra?: ReactNode   // à côté du titre (ex. genre et date de naissance d'un élève)
  titleClass?: string
  description?: string
  children: ReactNode
}) {
  useEffect(() => (open ? pushCloser(() => onOpenChange(false)) : undefined), [open, onOpenChange])

  return (
    <Drawer.Root open={open} onOpenChange={onOpenChange}>
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-50 bg-black/40" />
        <Drawer.Content
          className="fixed inset-x-0 bottom-0 z-50 mx-auto flex max-h-[92dvh] max-w-lg flex-col rounded-t-3xl bg-surface text-ink outline-none">
          <div aria-hidden className="mx-auto mt-3 h-1.5 w-12 shrink-0 rounded-full bg-line" />
          <div className="px-5 pt-3">
            <Drawer.Title className={`text-lg font-bold ${titleClass}`}>{title}{titleExtra && <span className="ms-2 text-sm font-semibold">{titleExtra}</span>}</Drawer.Title>
            {description
              ? <Drawer.Description className="mt-0.5 text-sm text-muted">{description}</Drawer.Description>
              : <Drawer.Description className="sr-only">{title}</Drawer.Description>}
          </div>
          <div className="overflow-y-auto px-5 pt-4 pb-[calc(1.25rem+env(safe-area-inset-bottom))]">{children}</div>
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  )
}
