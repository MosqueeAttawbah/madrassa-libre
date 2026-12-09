import { HeartPulse } from 'lucide-react'
import { t } from '../../lib/i18n'

/** Encadré « Informations importantes » (allergie, traitement…) sur la fiche d'un élève. */
export function ImportantInfoNote({ texte, className = '' }: { texte: string | null | undefined; className?: string }) {
  if (!texte) return null
  return (
    <div role="note" className={`flex gap-2 rounded-2xl bg-warning-soft p-3 text-sm text-ink ${className}`}>
      <HeartPulse aria-hidden size={18} className="mt-0.5 shrink-0 text-warning" />
      <p className="min-w-0 whitespace-pre-line break-words">
        <span className="block font-semibold text-warning">{t('infos.label')}</span>{texte}
      </p>
    </div>
  )
}

/** Mention RGPD sous le champ « Informations importantes » (données de santé d'un mineur). */
export function HealthDataNotice() {
  return (
    <p className="-mt-2 text-xs text-muted">
      {t('infos.rgpd')}{' '}
      <a href="/confidentialite.html#sante" target="_blank" rel="noreferrer" className="underline">{t('infos.rgpdLink')}</a>
    </p>
  )
}

/** Petit pictogramme dans les listes : l'élève a des informations importantes. */
export function ImportantInfoIcon({ texte }: { texte: string | null | undefined }) {
  if (!texte) return null
  return (
    <span title={texte} className="inline-flex shrink-0 text-warning">
      <HeartPulse aria-hidden size={16} /><span className="sr-only">{t('infos.label')} : {texte}</span>
    </span>
  )
}
