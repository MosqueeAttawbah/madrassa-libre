import { CheckCircle2, Info, XCircle } from 'lucide-react'
import { createContext, useCallback, useContext, useState, type ReactNode } from 'react'

type Tone = 'success' | 'error' | 'info'
interface ToastItem { id: number; message: string; tone: Tone; action?: { label: string; onClick: () => void } }
interface ToastApi { show: (message: string, opts?: { tone?: Tone; action?: ToastItem['action']; duration?: number }) => void }

const Ctx = createContext<ToastApi | null>(null)
const ICONS = { success: CheckCircle2, error: XCircle, info: Info }
const TONES = { success: 'text-success', error: 'text-danger', info: 'text-info' }

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([])
  const show = useCallback<ToastApi['show']>((message, opts = {}) => {
    const id = Date.now() + Math.random()
    setItems((l) => [...l, { id, message, tone: opts.tone ?? 'success', action: opts.action }])
    setTimeout(() => setItems((l) => l.filter((x) => x.id !== id)), opts.duration ?? 5000)
  }, [])

  return (
    <Ctx.Provider value={{ show }}>
      {children}
      <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-[60] flex flex-col items-center gap-2 px-4 lg:bottom-6">
        {items.map((it) => {
          const Icon = ICONS[it.tone]
          return (
            <div key={it.id} role="status"
              className="animate-fade-up pointer-events-auto flex w-full max-w-md items-center gap-3 rounded-2xl bg-ink px-4 py-3 text-sm text-bg shadow-lg">
              <Icon aria-hidden size={20} className={`shrink-0 ${TONES[it.tone]}`} />
              <span className="flex-1">{it.message}</span>
              {it.action && (
                <button onClick={() => { it.action!.onClick(); setItems((l) => l.filter((x) => x.id !== it.id)) }}
                  className="min-h-11 shrink-0 rounded-lg px-2 font-semibold text-accent">{it.action.label}</button>
              )}
            </div>
          )
        })}
      </div>
    </Ctx.Provider>
  )
}

export function useToast(): ToastApi {
  const ctx = useContext(Ctx)
  if (!ctx) throw new Error('useToast hors ToastProvider')
  return ctx
}
