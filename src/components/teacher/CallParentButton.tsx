import { MessageCircle, Phone } from 'lucide-react'
import { telHref } from '../../lib/format'
import { t } from '../../lib/i18n'
import { channelHref } from '../../lib/messages'
import { haptic } from '../../lib/native/haptics'

type Lien = 'PERE' | 'MERE' | 'TUTEUR' | 'AUTRE'

/**
 * Appel direct (lien tel: → composeur) + raccourci WhatsApp (wa.me, message prérempli facultatif).
 * Aucun coût : ce sont les applications du téléphone qui sont utilisées.
 */
export function CallParentButton({ prenom, nom, lien, precision, tel, compact, message }: {
  prenom: string | null
  nom?: string | null
  lien: Lien | null
  /** Lien « Autre » précisé (frère, grand-mère…) */
  precision?: string | null
  tel: string
  compact?: boolean
  message?: string
}) {
  const whatsapp = channelHref('whatsapp', { tel, email: null }, '', message ?? '')!.replace(/\?text=$/, '')
  if (compact) {
    return (
      <span className="inline-flex gap-2">
        <a href={telHref(tel)} onClick={haptic.tap}
          className="pressable inline-flex min-h-11 items-center gap-2 rounded-full bg-primary px-4 text-sm font-semibold text-primary-ink">
          <Phone aria-hidden size={16} />{t('teacher.callParent', { name: prenom ?? '' })}
        </a>
        <a href={whatsapp} target="_blank" rel="noreferrer" onClick={haptic.tap} aria-label={`WhatsApp ${prenom ?? ''}`}
          className="pressable grid h-11 w-11 place-items-center rounded-full bg-success text-white"><MessageCircle aria-hidden size={18} /></a>
      </span>
    )
  }
  return (
    <div className="flex gap-2">
      <a href={telHref(tel)} onClick={haptic.tap}
        className="pressable flex min-h-14 min-w-0 flex-1 items-center gap-3 rounded-2xl bg-primary-soft px-4 text-primary">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-primary text-primary-ink"><Phone aria-hidden size={18} /></span>
        <span className="min-w-0 flex-1">
          <span className="block break-words font-semibold">{prenom} {nom} {lien && <span className="text-sm font-normal opacity-80">({lien === 'AUTRE' && precision ? precision : t(`relations.${lien}`)})</span>}</span>
          <span className="block text-sm tabular-nums">{tel}</span>
        </span>
        <span className="text-sm font-semibold">{t('common.call')}</span>
      </a>
      <a href={whatsapp} target="_blank" rel="noreferrer" onClick={haptic.tap} aria-label={`WhatsApp ${prenom ?? ''}`} title="WhatsApp"
        className="pressable grid w-14 shrink-0 place-items-center rounded-2xl bg-success-soft text-success">
        <MessageCircle aria-hidden size={22} />
      </a>
    </div>
  )
}
