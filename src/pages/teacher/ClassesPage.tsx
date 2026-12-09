import { ChevronRight, School } from 'lucide-react'
import { Link } from 'react-router-dom'
import { ClassCard } from '../../components/teacher/ClassCard'
import { FiltreClasses } from '../../components/teacher/FiltreClasses'
import { PastilleCouleur } from '../../components/teacher/PastilleCouleur'
import { useAffichageClasses } from '../../lib/hooks/classesAffichage'
import { TopBar } from '../../components/shell/TopBar'
import { Async, EmptyState, ListSkeleton } from '../../components/ui/States'
import { formatDateLong, todayIso } from '../../lib/format'
import { t } from '../../lib/i18n'
import { useParametres, useSession } from '../../lib/hooks/session'
import { useNomClasse, useTeacherClasses } from '../../lib/hooks/teacher'
import { useMissingInfo } from '../../lib/hooks/vieEleve'
import { usePlanning } from '../../lib/hooks/effectifs'
import { libelleCreneau } from '../../lib/creneaux'

export default function ClassesPage() {
  const me = useSession()
  const { data: p } = useParametres()
  const classes = useTeacherClasses()
  const nomClasse = useNomClasse()
  const affichage = useAffichageClasses(me.real_id)
  const manquantes = useMissingInfo()
  const nbManquants = new Set((manquantes.data ?? []).map((e) => e.student_id)).size
  const auj = todayIso()
  const dans7 = (() => { const d = new Date(`${auj}T12:00:00`); d.setDate(d.getDate() + 7); return d.toISOString().slice(0, 10) })()
  const mesPermanences = (usePlanning(auj, dans7).data ?? []).filter((x) => x.prof_id === me.real_id)
  return (
    <>
      <TopBar title={t('nav.classes')}
        subtitle={<>{t('teacher.greeting', { name: me.prenom ?? me.nom })} · <span className="capitalize">{formatDateLong(todayIso())}</span>{p && ` · ${p.annee_courante}`}</>} />
      <div className="mx-auto lg:mx-0 max-w-2xl space-y-3 px-4 lg:px-8">
        {mesPermanences.map((x) => (
          <Link key={`${x.date_seance}${x.creneau}${x.role}`} to="/planning"
            className="pressable flex items-center gap-3 rounded-2xl bg-primary/10 px-4 py-3 text-sm ring-1 ring-primary/20">
            <span aria-hidden className="text-lg">{x.role === 'ACCUEIL' ? '🚪' : '🤲'}</span>
            <span className="flex-1"><b>{x.role === 'ACCUEIL' ? 'Vous faites l’accueil' : 'Vous faites les do’as'}</b>
              <span className="block first-letter:uppercase">{formatDateLong(x.date_seance)} · {libelleCreneau(x.creneau).toLowerCase()} — arrivez un peu en avance</span></span>
          </Link>
        ))}
        {nbManquants > 0 && (
          <Link to="/infos-manquantes"
            className="pressable flex min-h-12 items-center gap-3 rounded-2xl bg-warning-soft px-4 py-3 font-semibold ring-1 ring-warning/30">
            <span aria-hidden className="text-lg">⚠️</span>
            <span className="flex-1">Infos manquantes<span className="block text-xs font-normal text-muted">{nbManquants} élève(s) : date de naissance, fille/garçon, téléphone…</span></span>
            <ChevronRight aria-hidden size={18} className="text-muted rtl:rotate-180" />
          </Link>
        )}
        <Async {...classes} onRetry={() => void classes.mutate()} skeleton={<ListSkeleton rows={3} height="h-24" />}
          isEmpty={(d) => d.length === 0} empty={<EmptyState icon={School} title={t('teacher.noClass')} />}>
          {(list) => {
            const visibles = list.filter((c) => affichage.visible(c.id))
            return (
              <>
                <FiltreClasses classes={list.map((c) => ({ id: c.id, nom: nomClasse(c) }))} affichage={affichage} />
                {visibles.length === 0 && (
                  <p className="rounded-2xl bg-surface-2 p-4 text-sm text-muted">Aucune classe cochée.{' '}
                    <button type="button" className="font-medium text-primary underline" onClick={affichage.toutAfficher}>Tout afficher</button></p>
                )}
                {visibles.map((c) => (
                  <ClassCard key={c.id} classe={c} nom={nomClasse(c)} to={`/classes/${c.id}`} couleur={affichage.couleurs[c.id]}
                    pastille={<PastilleCouleur libelle={nomClasse(c)} couleur={affichage.couleurs[c.id]} onChange={(hex) => affichage.colorer(c.id, hex)} />} />
                ))}
              </>
            )
          }}
        </Async>
      </div>
    </>
  )
}
