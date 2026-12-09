import { formatCents } from '../../lib/format'
import { t } from '../../lib/i18n'
import type { FamilyBalance } from '../../lib/types'

/** Total dû / payé / reste + jauge de progression. */
export function TuitionSummary({ balance }: { balance: FamilyBalance }) {
  const ratio = balance.total_du_cents > 0 ? Math.min(1, balance.total_regle_cents / balance.total_du_cents) : 1
  const reste = Math.max(balance.solde_cents, 0)
  return (
    <div className="motif rounded-2xl bg-primary p-5 text-primary-ink shadow-sm">
      <div className="text-sm opacity-85">{t('tuition.year', { year: balance.annee_scolaire })}</div>
      <div className="mt-1 text-3xl font-bold tabular-nums">{reste > 0 ? formatCents(reste) : t('family.upToDate')}</div>
      {reste > 0 && <div className="text-sm opacity-85">{t('tuition.remaining')}</div>}
      <div className="mt-4 h-2.5 overflow-hidden rounded-full bg-white/25" role="progressbar"
        aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(ratio * 100)} aria-label={t('tuition.paid')}>
        <div className="h-full rounded-full bg-accent transition-[width] duration-500" style={{ width: `${ratio * 100}%` }} />
      </div>
      <dl className="mt-3 grid grid-cols-2 gap-2 text-sm">
        <div><dt className="opacity-85">{t('tuition.paid')}</dt><dd className="font-semibold tabular-nums">{formatCents(balance.total_regle_cents)}</dd></div>
        <div className="text-end"><dt className="opacity-85">{t('tuition.due')}</dt><dd className="font-semibold tabular-nums">{formatCents(balance.total_du_cents)}</dd></div>
      </dl>
    </div>
  )
}
