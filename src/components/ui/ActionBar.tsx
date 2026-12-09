import type { ReactNode } from 'react'

/** Barre d'action fixée en bas de l'écran (au-dessus des onglets sur mobile), avec réserve d'espace sous le contenu. */
export function ActionBar({ children }: { children: ReactNode }) {
  return (
    <>
      <div aria-hidden className="h-24" />
      <div className="fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-20 px-3 pb-2 lg:start-64 lg:bottom-4 lg:pb-0">
        <div className="animate-fade-up mx-auto flex max-w-2xl items-center gap-2 rounded-2xl bg-surface p-2 shadow-lg ring-1 ring-line lg:mx-8 lg:max-w-3xl">
          {children}
        </div>
      </div>
    </>
  )
}
