import { ReceiptText } from 'lucide-react'
import { formatCents, formatDate } from '../../lib/format'
import { t } from '../../lib/i18n'
import type { Payment } from '../../lib/types'
import { Badge } from '../ui/Badge'

/** Historique des paiements : tableau dense sur desktop, liste sur mobile. */
export function PaymentsTable({ payments, familyName, onReceipt, enSuppression }: {
  payments: Payment[]
  familyName?: (id: string) => string
  onReceipt: (p: Payment) => void
  /** Paiements dont la suppression attend les validations du secrétariat. */
  enSuppression?: Set<string>
}) {
  return (
    <>
      <table className="hidden w-full text-sm lg:table">
        <thead className="border-b border-line text-start text-xs text-muted">
          <tr>
            <th className="py-2 ps-4 text-start font-medium">{t('payments.date')}</th>
            {familyName && <th className="text-start font-medium">{t('payments.family')}</th>}
            <th className="text-start font-medium">Reçu</th>
            <th className="text-start font-medium">{t('payments.method')}</th>
            <th className="text-start font-medium">{t('payments.receivedBy')}</th>
            <th className="pe-4 text-end font-medium">Montant</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {payments.map((p) => (
            <tr key={p.id} className={`border-b border-line/60 last:border-0 ${p.annule ? 'text-muted line-through' : ''}`}
              title={p.annule ? `Supprimé : ${p.annule_motif}` : p.commentaire ?? undefined}>
              <td className="py-2 ps-4">{formatDate(p.date_paiement)}</td>
              {familyName && <td className="font-medium">{familyName(p.family_id)}</td>}
              <td className="font-mono text-xs">{p.reference_recu}</td>
              <td>{t(`payments.methods.${p.mode_paiement}`)}{p.numero_cheque && ` n° ${p.numero_cheque}`}{(p.mode_paiement === 'HELLOASSO' || p.mode_paiement === 'PAYPAL') && <Badge tone="info" className="ms-1.5">{t('online.badge')}</Badge>}{p.a_valider && !p.annule && <Badge tone="warning" className="ms-1.5">{t('online.toValidate')}</Badge>}</td>
              <td>{p.encaisse_par_nom}</td>
              <td className="pe-4 text-end font-semibold tabular-nums">{formatCents(p.montant_cents)}</td>
              <td className="pe-2 text-end whitespace-nowrap">
                <button onClick={() => onReceipt(p)} className="min-h-9 rounded-lg px-2 text-primary hover:bg-primary-soft" aria-label={`Reçu ${p.reference_recu}`}>
                  <ReceiptText aria-hidden size={16} />
                </button>
                {enSuppression?.has(p.id) && <Badge tone="warning" className="ms-1">Suppression en attente</Badge>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <ul className="divide-y divide-line lg:hidden">
        {payments.map((p) => (
          <li key={p.id}>
            <button onClick={() => onReceipt(p)} className={`flex min-h-16 w-full items-center gap-3 px-4 py-2 text-start ${p.annule ? 'text-muted line-through' : ''}`}>
              <div className="min-w-0 flex-1">
                <div className="break-words font-medium">{familyName ? familyName(p.family_id) : formatDate(p.date_paiement)}</div>
                <div className="break-words text-xs text-muted">{familyName && `${formatDate(p.date_paiement)} · `}{t(`payments.methods.${p.mode_paiement}`)} · {p.reference_recu}</div>
                {enSuppression?.has(p.id) && <Badge tone="warning">Suppression en attente</Badge>}
                {p.a_valider && !p.annule && <Badge tone="warning">{t('online.toValidate')}</Badge>}
              </div>
              <span className="font-semibold tabular-nums">{formatCents(p.montant_cents)}</span>
            </button>
          </li>
        ))}
      </ul>
    </>
  )
}
