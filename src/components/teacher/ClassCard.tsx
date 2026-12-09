import { CalendarClock, ChevronRight, Users } from 'lucide-react'
import type { ReactNode } from 'react'
import { t } from '../../lib/i18n'
import { libelleGroupe } from '../../lib/creneaux'
import { formatSlot, hasSessionToday } from '../../lib/schedule'
import type { ClassCard as ClassCardData } from '../../lib/types'
import { Badge } from '../ui/Badge'
import { PressableCard } from '../ui/PressableCard'

/** couleur : teinte choisie par le professeur ; pastille : sélecteur de couleur posé à côté du chevron. */
export function ClassCard({ classe, to, nom, couleur, pastille }: { classe: ClassCardData; to: string; nom?: string; couleur?: string; pastille?: ReactNode }) {
  const aujourdhui = hasSessionToday(classe)
  const carte = (
    <PressableCard to={to} className="flex items-center gap-4"
      style={couleur ? { background: `color-mix(in srgb, ${couleur} var(--mix-couleur-classe), var(--color-surface))`, borderInlineStart: `6px solid color-mix(in srgb, ${couleur} 100%, #000 18%)` } : undefined}>
      <div className="min-w-0 flex-1 space-y-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-lg font-semibold">{nom ?? classe.nom_classe}</h2>
          {libelleGroupe(classe.groupe) && <span className="text-xs text-muted">{libelleGroupe(classe.groupe)}</span>}
          {aujourdhui && (classe.appel_fait_aujourdhui
            ? <Badge tone="success">{t('teacher.rollCallDone')}</Badge>
            : <Badge tone="danger">{t('teacher.rollCallDue')}</Badge>)}
        </div>
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted">
          <span className="inline-flex items-center gap-1"><CalendarClock aria-hidden size={14} />{formatSlot(classe)}</span>
          <span className="inline-flex items-center gap-1"><Users aria-hidden size={14} />{t('common.pupils', { n: classe.effectif })}</span>
        </div>
      </div>
      {pastille && <span aria-hidden className="w-8 shrink-0" />}
      <ChevronRight aria-hidden className="shrink-0 text-muted rtl:rotate-180" />
    </PressableCard>
  )
  if (!pastille) return carte
  return <div className="relative">{carte}<div className="absolute inset-y-0 end-10 flex items-center">{pastille}</div></div>
}
