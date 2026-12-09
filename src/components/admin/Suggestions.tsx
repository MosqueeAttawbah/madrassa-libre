import { Bug, Check, Lightbulb } from 'lucide-react'
import useSWR from 'swr'
import { USE_MOCKS } from '../../lib/env'
import { formatDate } from '../../lib/format'
import { supabase } from '../../lib/supabase'

interface Suggestion { id: string; type: 'BUG' | 'AMELIORATION'; texte: string; cree_le: string; auteur: string }

/** Vue d'ensemble admin : bugs / améliorations envoyés par les profs (onglet Demandes), jusqu'à « Traité ». */
export function SuggestionsAdmin() {
  const { data, mutate } = useSWR(USE_MOCKS ? null : 'suggestions', async () =>
    ((await supabase.rpc('suggestions_a_traiter')).data ?? []) as Suggestion[])
  if (!data?.length) return null
  const traiter = async (id: string) => { await supabase.rpc('suggestion_traitee', { p_id: id }); await mutate() }
  return (
    <section className="space-y-2 rounded-2xl border border-danger/30 bg-danger-soft p-4">
      <h2 className="font-semibold text-danger">Bugs et améliorations signalés ({data.length})</h2>
      <ul className="space-y-2">
        {data.map((s) => (
          <li key={s.id} className="rounded-xl bg-surface/70 p-3">
            <div className="flex items-start gap-2">
              {s.type === 'BUG' ? <Bug aria-hidden size={18} className="mt-0.5 shrink-0 text-danger" /> : <Lightbulb aria-hidden size={18} className="mt-0.5 shrink-0 text-danger" />}
              <div className="min-w-0 flex-1">
                <p className="text-xs text-muted">{s.type === 'BUG' ? 'Bug' : 'Amélioration'} · {s.auteur || '?'} · {formatDate(s.cree_le.slice(0, 10))}</p>
                <p className="whitespace-pre-wrap break-words text-sm">{s.texte}</p>
              </div>
              <button type="button" onClick={() => void traiter(s.id)}
                className="pressable inline-flex min-h-9 shrink-0 items-center gap-1 rounded-full border border-line bg-surface px-3 text-xs font-semibold">
                <Check aria-hidden size={14} />Traité
              </button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  )
}
