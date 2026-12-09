import { CheckCircle2, Clock, XCircle } from 'lucide-react'
import { fromNow } from '../../lib/format'
import { t, type I18nKey } from '../../lib/i18n'
import type { PendingChange } from '../../lib/types'
import { Badge } from '../ui/Badge'

const STATUT = {
  EN_ATTENTE: { tone: 'warning', icon: Clock, cls: 'text-warning' },
  APPROUVE: { tone: 'success', icon: CheckCircle2, cls: 'text-success' },
  REJETE: { tone: 'danger', icon: XCircle, cls: 'text-danger' },
} as const

export const requestTitle = (r: PendingChange) => t(`requests.types.${r.table_cible}/${r.action}` as I18nKey)

export function requestSubject(r: PendingChange): string {
  const p = r.donnees_proposees
  if (r.donnees_avant && typeof r.donnees_avant.eleve === 'string') return r.donnees_avant.eleve
  if (r.table_cible === 'student') return `${String(p.prenom ?? '')} ${String(p.nom ?? '')}`.trim()
  if (r.table_cible === 'family') return Object.keys(p).length + ' champ(s)'
  if (r.table_cible === 'class') return `${String(r.donnees_avant?.nom_classe ?? '')} → ${String(p.nom_classe ?? '')}`
  return ''
}

/** Suivi du statut des demandes envoyées (enseignant et famille). */
export function RequestStatusList({ requests }: { requests: PendingChange[] }) {
  return (
    <ul className="divide-y divide-line overflow-hidden rounded-2xl bg-surface ring-1 ring-line">
      {requests.map((r) => {
        const s = STATUT[r.statut]
        return (
          <li key={r.id} className="flex items-start gap-3 p-4">
            <s.icon aria-hidden size={20} className={`mt-0.5 shrink-0 ${s.cls}`} />
            <div className="min-w-0 flex-1">
              <div className="font-medium">{requestTitle(r)}</div>
              <div className="text-sm text-muted">{requestSubject(r)} · {fromNow(r.date_demande)}</div>
              {r.motif_rejet && <p className="mt-1 rounded-lg bg-danger-soft px-2 py-1 text-sm">« {r.motif_rejet} »</p>}
            </div>
            <Badge tone={s.tone}>{t(`requests.statut.${r.statut}`)}</Badge>
          </li>
        )
      })}
    </ul>
  )
}
