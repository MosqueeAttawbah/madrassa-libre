import { Check, X } from 'lucide-react'
import { useState } from 'react'
import { fromNow } from '../../lib/format'
import { t } from '../../lib/i18n'
import type { Classe, FamilleLite, PendingChange } from '../../lib/types'
import { requestTitle } from '../shared/RequestStatusList'
import { Badge } from '../ui/Badge'
import { Button } from '../ui/Button'
import { inputClass } from '../ui/Field'
import { DiffViewer } from './DiffViewer'

/** Carte d'une demande : comparaison avant/après, Valider / Refuser (commentaire obligatoire pour refuser). */
export function ChangeRequestCard({ request: r, classes, families, selected, onSelect, readOnly, onDecide }: {
  request: PendingChange
  classes: Classe[]
  families: FamilleLite[]
  selected: boolean
  onSelect: (v: boolean) => void
  readOnly: boolean
  onDecide: (decision: 'APPROUVE' | 'REJETE', comment?: string, patch?: Record<string, unknown>) => Promise<void>
}) {
  const [refus, setRefus] = useState(false)
  const [comment, setComment] = useState('')
  const [rattachement, setRattachement] = useState('')
  const [busy, setBusy] = useState(false)
  const pending = r.statut === 'EN_ATTENTE'
  const decide = async (d: 'APPROUVE' | 'REJETE') => {
    setBusy(true)
    try { await onDecide(d, d === 'REJETE' ? comment.trim() : undefined, rattachement ? { family_id: rattachement } : undefined) }
    finally { setBusy(false) }
  }

  return (
    <article className={`rounded-2xl bg-surface p-4 ring-1 transition-shadow duration-150 ${selected ? 'ring-2 ring-primary' : 'ring-line'}`}>
      <header className="flex items-start gap-3">
        {pending && (
          <input type="checkbox" checked={selected} onChange={(e) => onSelect(e.target.checked)} aria-label="Sélectionner pour validation groupée"
            className="mt-1 h-5 w-5 shrink-0 accent-[var(--c-primary)]" />
        )}
        <div className="min-w-0 flex-1">
          <h3 className="font-semibold">{requestTitle(r)}</h3>
          <p className="text-sm text-muted">
            {r.auteur ? `${r.auteur.prenom ?? ''} ${r.auteur.nom}` : '?'} · {t(`roles.${r.role_auteur}`)} · {fromNow(r.date_demande)}
          </p>
        </div>
        {!pending && <Badge tone={r.statut === 'APPROUVE' ? 'success' : 'danger'}>{t(`requests.statut.${r.statut}`)}</Badge>}
      </header>

      <div className="mt-3">
        <DiffViewer request={r} classes={classes} families={families} rattachement={rattachement} onRattachement={pending ? setRattachement : undefined} />
      </div>
      {r.commentaire_auteur && <p className="mt-3 rounded-xl bg-surface-2 p-3 text-sm italic">« {r.commentaire_auteur} »</p>}
      {r.motif_rejet && <p className="mt-3 rounded-xl bg-danger-soft p-3 text-sm">« {r.motif_rejet} »</p>}

      {pending && (
        <div className="mt-4 space-y-2">
          {refus && (
            <textarea autoFocus rows={2} value={comment} onChange={(e) => setComment(e.target.value)}
              placeholder={t('admin.rejectComment')} aria-label={t('admin.rejectComment')} className={`${inputClass} py-2`} />
          )}
          <div className="flex gap-2">
            {!refus && (
              <Button className="flex-1 !bg-success !text-white" disabled={busy || readOnly} onClick={() => void decide('APPROUVE')}>
                <Check aria-hidden size={18} />{t('admin.approve')}
              </Button>
            )}
            {refus && <Button variant="secondary" onClick={() => { setRefus(false); setComment('') }}>{t('common.cancel')}</Button>}
            <Button variant="danger" className={refus ? 'flex-1' : ''} disabled={busy || readOnly || (refus && comment.trim().length < 3)}
              onClick={() => (refus ? void decide('REJETE') : setRefus(true))}>
              <X aria-hidden size={18} />{refus ? t('admin.confirmReject') : t('admin.reject')}
            </Button>
          </div>
        </div>
      )}
    </article>
  )
}
