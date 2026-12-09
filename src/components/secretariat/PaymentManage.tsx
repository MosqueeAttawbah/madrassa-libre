import { History, Pencil, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { useEncaisseurs } from '../../lib/encaisseurs'
import { formatCents, formatDate, formatTime, parseAmountToCents, todayIso } from '../../lib/format'
import { usePaymentHistory, usePaymentManagement, usePendingDeletions } from '../../lib/hooks/finance'
import { t } from '../../lib/i18n'
import type { FamilyBalance, HistoriquePaiement, ModePaiement, Payment } from '../../lib/types'
import { Button } from '../ui/Button'
import { SelectField, TextAreaField, TextField } from '../ui/Field'
import { useToast } from '../ui/Toast'

const MODES: ModePaiement[] = ['ESPECES', 'CHEQUE', 'VIREMENT', 'CB']
const ACTIONS: Record<HistoriquePaiement['action'], string> = {
  ENREGISTRE: 'Enregistré', MODIFIE: 'Modifié', SUPPRESSION_DEMANDEE: 'Suppression demandée',
  SUPPRESSION_VALIDEE_PAR: 'Suppression validée par', SUPPRESSION_REFUSEE: 'Suppression refusée par',
  SUPPRESSION_ABANDONNEE: 'Demande de suppression abandonnée par', SUPPRIME: 'Supprimé',
}
const CHAMPS: Record<string, string> = {
  family_id: 'Famille', date_paiement: 'Date', montant: 'Montant', mode_paiement: 'Mode', numero_cheque: 'Référence',
  encaisse_par_nom: 'Reçu par', commentaire: 'Note',
}
const dateLocale = (iso: string) => { const d = new Date(iso); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }

/** Modification, demande de suppression (2 validations du secrétariat par e-mail) et historique d'un paiement. */
export function PaymentManage({ payment, families, canWrite }: { payment: Payment; families?: FamilyBalance[]; canWrite: boolean }) {
  const [mode, setMode] = useState<'vue' | 'modifier' | 'supprimer'>('vue')
  const pending = usePendingDeletions().data?.find((d) => d.payment_id === payment.id)
  const history = usePaymentHistory(payment.id)
  const gestion = usePaymentManagement()
  const toast = useToast()
  const nomFamille = (id: unknown) => families?.find((f) => f.family_id === id)?.nom_famille ?? '—'
  const valeur = (champ: string, v: unknown) =>
    v === null || v === undefined || v === '' ? '—'
      : champ === 'montant' ? formatCents(Math.round(Number(v) * 100))
      : champ === 'date_paiement' ? formatDate(String(v))
      : champ === 'mode_paiement' ? t(`payments.methods.${String(v) as ModePaiement}`)
      : champ === 'family_id' ? nomFamille(v) : String(v)

  return (
    <section className="space-y-3">
      {pending && (
        <div className="space-y-2 rounded-xl bg-warning-soft p-3 text-sm">
          <p><b>Suppression demandée</b> par {pending.demandeur_nom ?? '?'} le {formatDate(pending.cree_le)} — motif : {pending.motif}</p>
          <p>Validations ({pending.validations.filter((v) => v.decision === 'VALIDE').length}/2) :{' '}
            {pending.validations.map((v) => `${v.valideur_nom} ${v.decision === 'VALIDE' ? '✓' : v.decision === 'REFUSE' ? '✗' : '(en attente)'}`).join(' · ')}</p>
          {canWrite && (
            <Button size="sm" variant="secondary" onClick={async () => {
              try { await gestion.abandonDeletion(pending.id); toast.show('Demande de suppression abandonnée.', { tone: 'info' }) }
              catch (e) { toast.show((e as Error).message, { tone: 'error' }) }
            }}>Abandonner la demande</Button>
          )}
        </div>
      )}

      {canWrite && !payment.annule && mode === 'vue' && (
        <div className="grid grid-cols-2 gap-2">
          <Button variant="secondary" disabled={!!pending} onClick={() => setMode('modifier')}><Pencil aria-hidden size={16} />Modifier</Button>
          <Button variant="danger" disabled={!!pending} onClick={() => setMode('supprimer')}><Trash2 aria-hidden size={16} />Supprimer</Button>
        </div>
      )}

      {mode === 'modifier' && (
        <FormModif payment={payment} families={families} onCancel={() => setMode('vue')} onSubmit={async (input, motif) => {
          try { await gestion.update(payment.id, input, motif); toast.show('Paiement modifié (ancienne version gardée dans l’historique).'); setMode('vue') }
          catch (e) { toast.show((e as Error).message, { tone: 'error' }) }
        }} />
      )}

      {mode === 'supprimer' && (
        <FormSuppr onCancel={() => setMode('vue')} onSubmit={async (motif) => {
          try {
            const noms = await gestion.requestDeletion(payment.id, motif)
            toast.show(`Lien de validation envoyé par e-mail à ${noms.join(' et ')}. Suppression après 2 validations.`, { duration: 8000 })
            setMode('vue')
          } catch (e) { toast.show((e as Error).message, { tone: 'error' }) }
        }} />
      )}

      <div>
        <h3 className="mb-2 flex items-center gap-1.5 text-sm font-semibold"><History aria-hidden size={16} />Historique</h3>
        {!history.data ? <p className="text-sm text-muted">…</p> : (
          <ol className="space-y-2 border-s-2 border-line ps-3 text-sm">
            {history.data.map((h) => (
              <li key={h.id}>
                <div><span className="text-muted">{formatDate(h.le)} {formatTime(h.le)}</span> · <b>{ACTIONS[h.action]}</b> {h.acteur_nom && <>{h.action === 'ENREGISTRE' || h.action === 'SUPPRIME' ? 'par ' : ''}{h.acteur_nom}</>}</div>
                {h.motif && h.action !== 'ENREGISTRE' && <div className="text-muted">Motif : {h.motif}</div>}
                {h.action === 'MODIFIE' && h.avant && h.apres && (
                  <ul className="text-xs text-muted">
                    {Object.keys(CHAMPS).filter((c) => JSON.stringify(h.avant![c] ?? null) !== JSON.stringify(h.apres![c] ?? null)).map((c) => (
                      <li key={c}>{CHAMPS[c]} : {valeur(c, h.avant![c])} → <span className="text-ink">{valeur(c, h.apres![c])}</span></li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
          </ol>
        )}
      </div>
    </section>
  )
}

function FormModif({ payment, families, onCancel, onSubmit }: {
  payment: Payment; families?: FamilyBalance[]; onCancel: () => void
  onSubmit: (input: Parameters<ReturnType<typeof usePaymentManagement>['update']>[1], motif: string) => Promise<void>
}) {
  const enLigne = payment.mode_paiement === 'HELLOASSO' || payment.mode_paiement === 'PAYPAL'
  const [v, setV] = useState({
    family_id: payment.family_id, montant: (payment.montant_cents / 100).toFixed(2).replace('.', ','), date: dateLocale(payment.date_paiement),
    mode: payment.mode_paiement, ref: payment.numero_cheque ?? '', par: payment.encaisse_par_nom, note: payment.commentaire ?? '', motif: '',
  })
  const [envoi, setEnvoi] = useState(false)
  const maj = (k: keyof typeof v) => (e: { target: { value: string } }) => setV({ ...v, [k]: e.target.value })
  const cents = parseAmountToCents(v.montant)
  const liste = useEncaisseurs()
  const encaisseurs = liste.includes(payment.encaisse_par_nom) ? liste : [payment.encaisse_par_nom, ...liste]
  return (
    <form className="space-y-3 rounded-xl p-3 ring-1 ring-line" onSubmit={async (e) => {
      e.preventDefault()
      setEnvoi(true)
      try {
        await onSubmit({
          family_id: v.family_id, montant_cents: cents, mode_paiement: v.mode as ModePaiement,
          date_paiement: v.date === dateLocale(payment.date_paiement) ? payment.date_paiement : new Date(`${v.date}T12:00:00`).toISOString(),
          numero_cheque: v.ref.trim() || null, encaisse_par_nom: v.par, commentaire: v.note.trim() || null,
        }, v.motif.trim())
      } finally { setEnvoi(false) }
    }}>
      {enLigne && <p className="text-xs text-muted">Paiement en ligne : seuls « Reçu par » et la note se modifient.</p>}
      {families && !enLigne && (
        <SelectField label={t('payments.family')} value={v.family_id} onChange={maj('family_id')}>
          {[...families].sort((a, b) => a.nom_famille.localeCompare(b.nom_famille, 'fr')).map((f) => (
            <option key={f.family_id} value={f.family_id}>{f.nom_famille}{f.code_famille ? ` (${f.code_famille})` : ''}</option>
          ))}
        </SelectField>
      )}
      <div className="grid grid-cols-2 gap-3">
        <TextField label={t('payments.amount')} inputMode="decimal" value={v.montant} onChange={maj('montant')} disabled={enLigne}
          error={cents > 0 ? undefined : 'Montant invalide'} />
        <TextField label={t('payments.date')} type="date" max={todayIso()} value={v.date} onChange={maj('date')} disabled={enLigne} />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <SelectField label={t('payments.method')} value={v.mode} onChange={maj('mode')} disabled={enLigne}>
          {(enLigne ? [payment.mode_paiement] : MODES).map((m) => <option key={m} value={m}>{t(`payments.methods.${m}`)}</option>)}
        </SelectField>
        <TextField label={t('payments.reference')} value={v.ref} onChange={maj('ref')} />
      </div>
      <SelectField label={t('payments.receivedBy')} value={v.par} onChange={maj('par')}>
        {encaisseurs.map((n) => <option key={n} value={n}>{n}</option>)}
      </SelectField>
      <TextField label={t('payments.note')} value={v.note} onChange={maj('note')} />
      <TextAreaField label="Motif de la modification (obligatoire)" rows={2} value={v.motif} onChange={maj('motif')} />
      <div className="grid grid-cols-2 gap-2">
        <Button variant="ghost" onClick={onCancel}>{t('common.cancel')}</Button>
        <Button type="submit" disabled={envoi || !v.motif.trim() || !(cents > 0)}>Enregistrer</Button>
      </div>
    </form>
  )
}

function FormSuppr({ onCancel, onSubmit }: { onCancel: () => void; onSubmit: (motif: string) => Promise<void> }) {
  const [motif, setMotif] = useState('')
  const [envoi, setEnvoi] = useState(false)
  return (
    <form className="space-y-3 rounded-xl bg-danger-soft/50 p-3 ring-1 ring-danger/30" onSubmit={async (e) => {
      e.preventDefault(); setEnvoi(true)
      try { await onSubmit(motif.trim()) } finally { setEnvoi(false) }
    }}>
      <p className="text-sm">Chaque membre du secrétariat reçoit un lien par e-mail. Le paiement n’est supprimé qu’après <b>2 validations</b> ;
        il reste ensuite visible, barré, avec tout son historique.</p>
      <TextAreaField label="Motif de la suppression (obligatoire)" rows={2} value={motif} onChange={(e) => setMotif(e.target.value)} />
      <div className="grid grid-cols-2 gap-2">
        <Button variant="ghost" onClick={onCancel}>{t('common.cancel')}</Button>
        <Button type="submit" variant="danger" disabled={envoi || motif.trim().length < 3}>Demander la suppression</Button>
      </div>
    </form>
  )
}
