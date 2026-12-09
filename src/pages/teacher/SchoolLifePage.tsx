import { InscriptionsLien } from '../../components/shared/InscriptionsLien'
import { CheckCheck, ShieldCheck, ShieldPlus, ShieldX, TriangleAlert, UserRoundCheck } from 'lucide-react'
import { useState } from 'react'
import { Navigate } from 'react-router-dom'
import { ChangeRequestCard } from '../../components/admin/ChangeRequestCard'
import { CalendrierTab } from '../../components/teacher/Calendrier'
import { TopBar } from '../../components/shell/TopBar'
import { Avatar, Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { inputClass } from '../../components/ui/Field'
import { Segmented } from '../../components/ui/Segmented'
import { Async, EmptyState, ListSkeleton } from '../../components/ui/States'
import { useToast } from '../../components/ui/Toast'
import { formatDayShort, fromNow } from '../../lib/format'
import { t } from '../../lib/i18n'
import { haptic } from '../../lib/native/haptics'
import { useFamiliesLite, usePendingChanges, useReviewChangeRequest } from '../../lib/hooks/admin'
import { aDroitsDirection, useEcarts, useResolveEcart, useSetDirection, useTeachersTeam } from '../../lib/hooks/schoolLife'
import { useSession } from '../../lib/hooks/session'
import { useAllClasses } from '../../lib/hooks/teacher'
import type { Ecart, MotifEcart, ProfEquipe } from '../../lib/types'

type Onglet = 'ecarts' | 'requests' | 'team' | 'calendrier'
const presence = (s: Ecart['statut_avant']) => t(`status.${s}`)
const estPresent = (s: Ecart['statut_avant']) => s === 'PRESENT' || s === 'RETARD'

/** Vie scolaire : réservé au directeur, à ses 2 adjoints éventuels et à l'administrateur. */
export default function SchoolLifePage() {
  const me = useSession()
  const [onglet, setOnglet] = useState<Onglet>('ecarts')
  const ecarts = useEcarts('A_TRAITER')
  const demandes = usePendingChanges('pending')
  if (!aDroitsDirection(me)) return <Navigate to="/" replace />
  const demandesProfs = (demandes.data ?? []).filter((d) => d.role_auteur === 'professeur')

  return (
    <>
      <TopBar title={t('schoolLife.title')} subtitle={t('schoolLife.subtitle')} />
      <InscriptionsLien />
      <div className="mx-auto lg:mx-0 max-w-3xl space-y-4 px-4 lg:px-8">
        <Segmented label="Onglet" value={onglet} onChange={setOnglet} className="max-w-full" options={[
          { value: 'ecarts', label: t('schoolLife.tabs.ecarts'), count: ecarts.data?.length || undefined },
          { value: 'requests', label: t('schoolLife.tabs.requests'), count: demandesProfs.length || undefined },
          { value: 'team', label: t('schoolLife.tabs.team') },
          { value: 'calendrier', label: 'Calendrier' },
        ]} />
        {onglet === 'ecarts' && <EcartsTab />}
        {onglet === 'requests' && <RequestsTab />}
        {onglet === 'team' && <TeamTab />}
        {onglet === 'calendrier' && <CalendrierTab />}
      </div>
    </>
  )
}

// --------------------------------------------------------------- Écarts d'appel
function EcartsTab() {
  const [vue, setVue] = useState<'A_TRAITER' | 'HISTORIQUE'>('A_TRAITER')
  const liste = useEcarts(vue)
  return (
    <div className="space-y-3">
      <Segmented label="Écarts" value={vue} onChange={setVue} options={[
        { value: 'A_TRAITER', label: t('schoolLife.toHandle') }, { value: 'HISTORIQUE', label: t('schoolLife.history') },
      ]} />
      <Async {...liste} onRetry={() => void liste.mutate()} skeleton={<ListSkeleton rows={3} height="h-36" />}
        isEmpty={(d) => d.length === 0}
        empty={<EmptyState icon={UserRoundCheck} title={vue === 'A_TRAITER' ? t('schoolLife.noEcart') : t('schoolLife.noHistory')} />}>
        {(l) => <div className="space-y-3">{l.map((e) => <EcartCard key={e.id} ecart={e} />)}</div>}
      </Async>
    </div>
  )
}

function EcartCard({ ecart: e }: { ecart: Ecart }) {
  const me = useSession()
  const toast = useToast()
  const resolve = useResolveEcart()
  const [motif, setMotif] = useState<MotifEcart | null>(null)
  const [commentaire, setCommentaire] = useState('')
  const [busy, setBusy] = useState(false)
  const aTraiter = e.etat === 'A_TRAITER'
  const motifs: MotifEcart[] = estPresent(e.statut_avant) ? ['PARTI_AVEC_PARENT', 'ERREUR', 'AUTRE'] : ['RETARD', 'ERREUR', 'AUTRE']

  async function clore() {
    if (!motif) return
    setBusy(true)
    try { await resolve(e.id, motif, commentaire.trim() || null); haptic.success(); toast.show(t('schoolLife.resolved')) }
    catch (err) { haptic.error(); toast.show((err as Error).message, { tone: 'error' }) }
    finally { setBusy(false) }
  }

  return (
    <article className={`rounded-2xl bg-surface p-4 ring-1 ${aTraiter ? 'ring-2 ring-danger' : 'ring-line'}`}>
      <header className="flex items-start gap-3">
        {aTraiter && <TriangleAlert aria-hidden size={22} className="mt-0.5 shrink-0 text-danger" />}
        <div className="min-w-0 flex-1">
          <h3 className="font-semibold">{e.eleve}</h3>
          <p className="text-sm text-muted">
            {e.classe} · <span className="capitalize">{formatDayShort(e.date_seance)}</span> {e.creneau === 'MATIN' ? 'matin' : 'après-midi'} · {fromNow(e.signale_le)}
          </p>
        </div>
        {e.motif ? <Badge tone={e.etat === 'TRAITE' ? 'success' : 'info'}>{t(`schoolLife.motifs.${e.motif}`)}</Badge>
          : <Badge tone="danger">{t('rollcall.ecart.unexplained')}</Badge>}
      </header>
      <p className="mt-3 text-sm">
        <span className="font-semibold">{t('schoolLife.ecartLine', { avant: presence(e.statut_avant), apres: presence(e.statut_apres) })}</span>
        <span className="text-muted"> · {t('schoolLife.by', { avant: e.avant_par, apres: e.signale_par })}</span>
      </p>
      {e.commentaire && <p className="mt-2 rounded-xl bg-surface-2 p-3 text-sm italic">« {e.commentaire} »</p>}
      {e.etat === 'TRAITE' && e.traite_par && <p className="mt-2 text-xs text-muted">Traité par {e.traite_par}{e.traite_le && ` · ${fromNow(e.traite_le)}`}</p>}

      {aTraiter && (
        <div className="mt-4 space-y-2">
          <div role="radiogroup" aria-label="Explication" className="flex flex-wrap gap-2">
            {motifs.map((m) => (
              <button key={m} type="button" role="radio" aria-checked={motif === m} onClick={() => setMotif(m)}
                className={`pressable min-h-10 rounded-full px-3.5 text-sm font-medium ring-1 ${motif === m ? 'bg-primary text-primary-ink ring-primary' : 'bg-surface ring-line'}`}>
                {m === 'AUTRE' ? t('schoolLife.other') : t(`schoolLife.motifs.${m}`)}
              </button>
            ))}
          </div>
          {motif && (
            <input value={commentaire} onChange={(ev) => setCommentaire(ev.target.value)} maxLength={300}
              placeholder={motif === 'AUTRE' ? t('schoolLife.otherRequired') : t('rollcall.ecart.comment')}
              aria-label={t('rollcall.ecart.comment')} className={inputClass} />
          )}
          <Button block disabled={!motif || busy || me.impersonating || (motif === 'AUTRE' && commentaire.trim().length < 3)} onClick={() => void clore()}>
            <CheckCheck aria-hidden size={18} />{t('schoolLife.resolve')}
          </Button>
        </div>
      )}
    </article>
  )
}

// ------------------------------------------------------ Demandes des professeurs
function RequestsTab() {
  const me = useSession()
  const toast = useToast()
  const changes = usePendingChanges('pending')
  const classes = useAllClasses()
  const families = useFamiliesLite()
  const review = useReviewChangeRequest()
  const liste = (changes.data ?? []).filter((r) => r.role_auteur === 'professeur')
  return (
    <Async {...changes} onRetry={() => void changes.mutate()} skeleton={<ListSkeleton rows={3} height="h-40" />}
      isEmpty={() => liste.length === 0} empty={<EmptyState icon={CheckCheck} title={t('schoolLife.noRequest')} />}>
      {() => (
        <div className="space-y-3">
          {liste.map((r) => (
            <ChangeRequestCard key={r.id} request={r} classes={classes.data ?? []} families={families.data ?? []}
              readOnly={me.impersonating} selected={false} onSelect={() => undefined}
              onDecide={async (d, c, p) => {
                try {
                  await review(r.id, d, c, p); haptic.success()
                  toast.show(d === 'APPROUVE' ? 'Demande validée.' : 'Demande refusée.', { tone: d === 'APPROUVE' ? 'success' : 'info' })
                } catch (e) { haptic.error(); toast.show((e as Error).message, { tone: 'error' }) }
              }} />
          ))}
        </div>
      )}
    </Async>
  )
}

// --------------------------------------------------------- Équipe de direction
function TeamTab() {
  const me = useSession()
  const toast = useToast()
  const team = useTeachersTeam()
  const setDirection = useSetDirection()
  const peutModifier = !me.impersonating && (me.role === 'admin' || me.direction === 'DIRECTEUR')
  const nbAdjoints = (team.data ?? []).filter((p) => p.direction === 'ADJOINT').length

  async function changer(p: ProfEquipe, niveau: ProfEquipe['direction']) {
    try { await setDirection(p.id, niveau); haptic.success(); toast.show(t('schoolLife.team.updated')) }
    catch (e) { haptic.error(); toast.show((e as Error).message, { tone: 'error' }) }
  }

  return (
    <div className="space-y-3">
      <p className="rounded-2xl bg-surface-2 p-3 text-sm">{t('schoolLife.team.intro')}</p>
      {!peutModifier && <p className="text-sm text-muted">{t('schoolLife.team.onlyDirector')}</p>}
      <Async {...team} onRetry={() => void team.mutate()} skeleton={<ListSkeleton rows={6} />}>
        {(l) => (
          <ul className="divide-y divide-line overflow-hidden rounded-2xl bg-surface ring-1 ring-line">
            {l.map((p) => (
              <li key={p.id} className="flex min-h-16 items-center gap-3 px-4 py-2">
                <Avatar prenom={p.prenom} nom={p.nom} />
                <div className="min-w-0 flex-1">
                  <div className="break-words font-medium">{p.prenom} {p.nom}</div>
                  {p.direction && <div className="flex items-center gap-1 text-sm text-primary"><ShieldCheck aria-hidden size={14} />
                    {p.direction === 'DIRECTEUR' ? t('schoolLife.team.directeur') : t('schoolLife.team.adjoint')}</div>}
                </div>
                {peutModifier && p.direction !== 'DIRECTEUR' && p.id !== me.effective_id && (
                  p.direction === 'ADJOINT'
                    ? <Button size="sm" variant="secondary" className="w-11 shrink-0 !px-0" aria-label={t('schoolLife.team.remove')} title={t('schoolLife.team.remove')}
                        onClick={() => void changer(p, null)}><ShieldX aria-hidden size={20} /></Button>
                    : <Button size="sm" variant="accent" className="w-11 shrink-0 !px-0" disabled={nbAdjoints >= 2}
                        aria-label={t('schoolLife.team.give')} title={nbAdjoints >= 2 ? t('schoolLife.team.max') : t('schoolLife.team.give')}
                        onClick={() => void changer(p, 'ADJOINT')}><ShieldPlus aria-hidden size={20} /></Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </Async>
    </div>
  )
}
