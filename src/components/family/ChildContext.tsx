import { createContext, useContext, useState, type ReactNode } from 'react'
import { useChildren } from '../../lib/hooks/family'
import type { Student } from '../../lib/types'

interface ChildState { children: Student[] | undefined; selected: Student | undefined; select: (id: string) => void; error: unknown; retry: () => void }
const Ctx = createContext<ChildState | null>(null)

/** Enfant sélectionné, partagé entre les onglets famille : la bascule se fait sans rechargement. */
export function ChildProvider({ children: content }: { children: ReactNode }) {
  const kids = useChildren()
  const [id, setId] = useState<string | null>(() => {
    try { return sessionStorage.getItem('madrassa.child') } catch { return null }
  })
  const list = kids.data
  const selected = list?.find((c) => c.id === id) ?? list?.[0]
  const select = (next: string) => {
    setId(next)
    try { sessionStorage.setItem('madrassa.child', next) } catch { /* indisponible */ }
  }
  return (
    <Ctx.Provider value={{ children: list, selected, select, error: kids.error, retry: () => void kids.mutate() }}>
      {content}
    </Ctx.Provider>
  )
}

export function useSelectedChild(): ChildState {
  const ctx = useContext(Ctx)
  if (!ctx) throw new Error('useSelectedChild hors ChildProvider')
  return ctx
}
