import { School } from 'lucide-react'
import { Navigate } from 'react-router-dom'
import { ClassCard } from '../../components/teacher/ClassCard'
import { FiltreClasses } from '../../components/teacher/FiltreClasses'
import { useAffichageClasses } from '../../lib/hooks/classesAffichage'
import { useSession } from '../../lib/hooks/session'
import { TopBar } from '../../components/shell/TopBar'
import { Async, EmptyState, ListSkeleton } from '../../components/ui/States'
import { t } from '../../lib/i18n'
import { useNomClasse, useTeacherClasses } from '../../lib/hooks/teacher'
import { hasSessionToday } from '../../lib/schedule'

/**
 * Onglets « Appel » et « Notes » : ouvre directement la classe du jour (ou l'unique classe),
 * sinon propose de choisir.
 */
export default function ClassPickerPage({ target }: { target: 'roll-call' | 'grades' }) {
  const me = useSession()
  const affichage = useAffichageClasses(me.real_id)
  const nomClasse = useNomClasse()
  const classes = useTeacherClasses()
  const tout = classes.data
  const filtrees = tout?.filter((c) => affichage.visible(c.id))
  // Classes masquées ignorées, sauf si le professeur les a toutes décochées.
  const list = filtrees?.length ? filtrees : tout
  if (list) {
    const duJour = list.filter((c) => hasSessionToday(c) && (target === 'grades' || !c.appel_fait_aujourdhui))
    const seule = list.length === 1 ? list[0] : duJour.length === 1 ? duJour[0] : undefined
    if (seule) return <Navigate to={`/classes/${seule.id}/${target}`} replace />
  }
  return (
    <>
      <TopBar title={target === 'roll-call' ? t('nav.rollCall') : t('nav.grades')} subtitle={t('teacher.pickClass')} />
      <div className="mx-auto lg:mx-0 max-w-2xl space-y-3 px-4 lg:px-8">
        <Async {...classes} onRetry={() => void classes.mutate()} skeleton={<ListSkeleton rows={3} height="h-24" />}
          isEmpty={(d) => d.length === 0} empty={<EmptyState icon={School} title={t('teacher.noClass')} />}>
          {(l) => (
            <>
              <FiltreClasses classes={l.map((c) => ({ id: c.id, nom: nomClasse(c) }))} affichage={affichage} />
              {(l.some((c) => affichage.visible(c.id)) ? l.filter((c) => affichage.visible(c.id)) : l).map((c) => (
                <ClassCard key={c.id} classe={c} nom={nomClasse(c)} couleur={affichage.couleurs[c.id]} to={`/classes/${c.id}/${target}`} />
              ))}
            </>
          )}
        </Async>
      </div>
    </>
  )
}
