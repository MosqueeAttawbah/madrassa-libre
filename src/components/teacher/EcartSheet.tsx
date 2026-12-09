import { CircleHelp, Clock, DoorOpen, Undo2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { t } from '../../lib/i18n'
import type { MotifEcart } from '../../lib/types'
import { BottomSheet } from '../ui/BottomSheet'
import { Button } from '../ui/Button'
import { inputClass } from '../ui/Field'

export type Choix = MotifEcart | 'INCONNU'

/**
 * Le professeur change la présence d'un élève par rapport à l'appel d'un collègue :
 * il doit expliquer l'écart. « Je ne sais pas » (ou aucune explication) prévient la direction.
 */
export function EcartSheet({ open, onOpenChange, eleve, profAvant, versPresent, valeur, onValider }: {
  open: boolean
  onOpenChange: (o: boolean) => void
  eleve: string
  profAvant: string
  versPresent: boolean      // absent → présent (sinon présent → absent)
  valeur: Choix | null
  onValider: (choix: Choix, commentaire: string) => void
}) {
  const [choix, setChoix] = useState<Choix | null>(valeur)
  const [commentaire, setCommentaire] = useState('')
  useEffect(() => { if (open) { setChoix(valeur); setCommentaire('') } }, [open, valeur])

  const options: { v: Choix; label: string; hint: string; icon: typeof Clock; danger?: boolean }[] = versPresent
    ? [
        { v: 'RETARD', label: t('rollcall.ecart.RETARD'), hint: t('rollcall.ecart.RETARD_hint'), icon: Clock },
        { v: 'ERREUR', label: t('rollcall.ecart.ERREUR_toPresent'), hint: t('rollcall.ecart.ERREUR_hint'), icon: Undo2 },
      ]
    : [
        { v: 'PARTI_AVEC_PARENT', label: t('rollcall.ecart.PARTI_AVEC_PARENT'), hint: t('rollcall.ecart.PARTI_AVEC_PARENT_hint'), icon: DoorOpen },
        { v: 'ERREUR', label: t('rollcall.ecart.ERREUR_toAbsent'), hint: t('rollcall.ecart.ERREUR_hint'), icon: Undo2 },
        { v: 'INCONNU', label: t('rollcall.ecart.INCONNU'), hint: t('rollcall.ecart.INCONNU_hint'), icon: CircleHelp, danger: true },
      ]

  return (
    <BottomSheet open={open} onOpenChange={onOpenChange} title={t('rollcall.ecart.title', { prof: profAvant })}
      description={versPresent ? t('rollcall.ecart.wasAbsent', { eleve }) : t('rollcall.ecart.wasPresent', { eleve })}>
      <div className="space-y-3">
        <div role="radiogroup" aria-label="Explication" className="space-y-2">
          {options.map((o) => {
            const actif = choix === o.v
            return (
              <button key={o.v} type="button" role="radio" aria-checked={actif} onClick={() => setChoix(o.v)}
                className={`pressable flex w-full items-start gap-3 rounded-2xl p-3 text-start ring-1 transition-colors ${
                  actif ? (o.danger ? 'bg-danger-soft ring-2 ring-danger' : 'bg-primary-soft ring-2 ring-primary') : 'bg-surface ring-line'}`}>
                <o.icon aria-hidden size={22} className={`mt-0.5 shrink-0 ${o.danger ? 'text-danger' : 'text-primary'}`} />
                <span>
                  <span className="block font-semibold">{o.label}</span>
                  <span className="block text-sm text-muted">{o.hint}</span>
                </span>
              </button>
            )
          })}
        </div>
        <input value={commentaire} onChange={(e) => setCommentaire(e.target.value)} placeholder={t('rollcall.ecart.comment')}
          aria-label={t('rollcall.ecart.comment')} maxLength={300} className={inputClass} />
        <Button size="lg" block disabled={!choix} onClick={() => { if (choix) { onValider(choix, commentaire.trim()); onOpenChange(false) } }}>
          {t('rollcall.ecart.validate')}
        </Button>
      </div>
    </BottomSheet>
  )
}
