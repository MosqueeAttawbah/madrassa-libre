import { Printer, Share2 } from 'lucide-react'
import { formatCents, formatDate } from '../../lib/format'
import { t } from '../../lib/i18n'
import { channelHref, messageRecu } from '../../lib/messages'
import { imprimer } from '../../lib/native/print'
import type { FamilyBalance, Payment } from '../../lib/types'
import { BottomSheet } from '../ui/BottomSheet'
import { Button } from '../ui/Button'
import { useToast } from '../ui/Toast'
import { PaymentManage } from './PaymentManage'

/** Aperçu du reçu, imprimable en PDF (desktop) et partageable par WhatsApp. */
export function ReceiptPreview({ payment, family, etablissement, onOpenChange, manage }: {
  payment: Payment | null
  family: FamilyBalance | undefined
  etablissement: string
  onOpenChange: (o: boolean) => void
  /** Personnel : modifier / supprimer (double validation) et historique. */
  manage?: { families?: FamilyBalance[]; canWrite: boolean }
}) {
  const toast = useToast()
  const texte = payment && family ? messageRecu({
    etablissement, prenomResp: family.resp1_prenom, nomFamille: family.nom_famille, montantCents: payment.montant_cents,
    mode: payment.mode_paiement, date: payment.date_paiement, reference: payment.reference_recu, soldeCents: family.solde_cents,
  }) : ''
  return (
    <BottomSheet open={!!payment} onOpenChange={onOpenChange} title={t('receipt.title')} description={payment?.reference_recu}>
      {payment && (
        <div className="space-y-4">
          <article className="print-area motif rounded-2xl bg-surface p-5 ring-1 ring-line">
            <header className="flex items-center gap-3 border-b border-line pb-3">
              <img src="/icon.svg" alt="" className="h-10 w-10" />
              <div>
                <div className="font-bold text-primary">{etablissement}</div>
                <div className="text-xs text-muted">{t('receipt.title')} n° {payment.reference_recu}</div>
              </div>
            </header>
            <dl className="mt-3 grid grid-cols-2 gap-y-2 text-sm">
              <dt className="text-muted">{t('payments.family')}</dt><dd className="text-end font-medium">{family?.nom_famille}</dd>
              <dt className="text-muted">{t('payments.date')}</dt><dd className="text-end">{formatDate(payment.date_paiement)}</dd>
              <dt className="text-muted">{t('payments.method')}</dt><dd className="text-end">{t(`payments.methods.${payment.mode_paiement}`)}{payment.numero_cheque && ` n° ${payment.numero_cheque}`}</dd>
              <dt className="text-muted">{t('payments.receivedBy')}</dt><dd className="text-end">{payment.encaisse_par_nom}</dd>
            </dl>
            <div className="mt-4 flex items-baseline justify-between border-t border-line pt-3">
              <span className="text-sm text-muted">Montant reçu</span>
              <span className="text-2xl font-bold tabular-nums">{formatCents(payment.montant_cents)}</span>
            </div>
            {payment.annule && <p className="mt-2 rounded-lg bg-danger-soft p-2 text-sm text-danger">Supprimé{payment.annule_le ? ` le ${formatDate(payment.annule_le)}` : ''} : {payment.annule_motif}</p>}
          </article>
          <div className="grid grid-cols-2 gap-2">
            <Button variant="secondary" onClick={() => imprimer(`Reçu ${payment.reference_recu ?? ''}`.trim()).catch((e: Error) => toast.show(e.message, { tone: 'error' }))}><Printer aria-hidden size={18} />{t('receipt.print')}</Button>
            {family && (
              <a href={channelHref('whatsapp', { tel: family.resp1_tel ?? family.resp2_tel ?? '', email: family.email_principal }, t('receipt.title'), texte) ?? '#'}
                target="_blank" rel="noreferrer"
                className="pressable inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-success px-4 text-sm font-semibold text-white">
                <Share2 aria-hidden size={18} />WhatsApp
              </a>
            )}
          </div>
          {manage && <PaymentManage key={payment.id} payment={payment} families={manage.families} canWrite={manage.canWrite} />}
        </div>
      )}
    </BottomSheet>
  )
}
