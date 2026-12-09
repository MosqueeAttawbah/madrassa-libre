import { Banknote, CalendarCheck, CheckCheck, Eye, Inbox, Search, School, Users, Wallet } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../../auth/AuthProvider'
import { BarChart, LineChart } from '../../components/admin/Charts'
import { ChangeRequestCard } from '../../components/admin/ChangeRequestCard'
import { SuggestionsAdmin } from '../../components/admin/Suggestions'
import { VirementsAValider } from '../../components/secretariat/Virements'
import { DemandesAcces } from '../../components/secretariat/DemandesAcces'
import { PaiementsLibres } from '../../components/secretariat/PaiementsLibres'
import { TopBar } from '../../components/shell/TopBar'
import { ActionBar } from '../../components/ui/ActionBar'
import { Avatar } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { inputClass } from '../../components/ui/Field'
import { Card } from '../../components/ui/PressableCard'
import { Segmented } from '../../components/ui/Segmented'
import { StatTile } from '../../components/ui/StatTile'
import { Async, EmptyState, ListSkeleton, Skeleton } from '../../components/ui/States'
import { DataAlert } from '../../components/ui/DataAlert'
import { useToast } from '../../components/ui/Toast'
import { formatCents, formatDayMonth, formatMonth } from '../../lib/format'
import { t } from '../../lib/i18n'
import { haptic } from '../../lib/native/haptics'
import { correspond } from '../../lib/search'
import { useFamiliesLite, useOverviewStats, usePendingChanges, useProfiles, useReviewChangeRequest } from '../../lib/hooks/admin'
import { useSession } from '../../lib/hooks/session'
import { useFamilyBalances } from '../../lib/hooks/finance'
import { useAllClasses } from '../../lib/hooks/teacher'
import type { Role } from '../../lib/types'

const euroCourt = (c: number) => `${Math.round(c / 100).toLocaleString('fr-FR')} €`

// ------------------------------------------------------------ Vue d'ensemble
export function OverviewPage() {
  const stats = useOverviewStats()
  // Réglé / total dû de l'année (le reste à recouvrer en rouge = total dû − réglé, trop-perçus non comptés)
  const soldes = useFamilyBalances()
  const recouvrement = useMemo(() => {
    const l = soldes.data ?? []
    const du = l.reduce((s, f) => s + f.total_du_cents, 0)
    const reste = l.reduce((s, f) => s + Math.max(0, f.solde_cents), 0)
    return du > 0 ? { du, regle: du - reste, part: (du - reste) / du } : null
  }, [soldes.data])
  const navigate = useNavigate()
  return (
    <>
      <TopBar title={t('nav.overview')} />
      <div className="mx-auto lg:mx-0 max-w-6xl space-y-5 px-4 lg:px-8">
        <SuggestionsAdmin />
        <Async {...stats} onRetry={() => void stats.mutate()}
          skeleton={<div className="grid grid-cols-2 gap-3 lg:grid-cols-3">{Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-24" />)}</div>}>
          {(s) => (
            <>
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
                <StatTile icon={Users} label={t('admin.kpi.pupils')} value={String(s.eleves_actifs)} hint={`${s.familles} familles · ${s.classes} classes`} />
                <StatTile icon={CalendarCheck} label={t('admin.kpi.attendance')} value={s.taux_presence_30j === null ? '—' : `${String(s.taux_presence_30j).replace('.', ',')} %`}
                  tone={s.taux_presence_30j !== null && s.taux_presence_30j < 85 ? 'warning' : 'success'} />
                <StatTile icon={Banknote} label={t('admin.kpi.collectedMonth')} value={formatCents(s.encaisse_mois_cents)} />
                <StatTile icon={Wallet} label={t('admin.kpi.outstanding')} value={formatCents(s.reste_a_recouvrer_cents)} tone="danger"
                  progression={recouvrement ? { part: recouvrement.part,
                    libelle: `${formatCents(recouvrement.regle)} réglés sur ${formatCents(recouvrement.du)} · ${Math.round(recouvrement.part * 100)} %` } : undefined} />
                <Link to="/validation" className="pressable rounded-2xl">
                  <StatTile icon={Inbox} label={t('admin.kpi.pending')} value={String(s.demandes_en_attente)} tone={s.demandes_en_attente ? 'accent' : 'default'} />
                </Link>
                <Link to="/classes" className="pressable rounded-2xl">
                  <StatTile icon={School} label={t('nav.classes')} value={String(s.classes)} />
                </Link>
              </div>
              {s.ecarts_a_traiter > 0 && (
                <DataAlert title={t('admin.alerts.ecarts', { n: s.ecarts_a_traiter })} actionLabel={t('admin.alerts.show')} onAction={() => navigate('/suivi')}>
                  {t('admin.alerts.ecartsHint')}
                </DataAlert>
              )}
              {s.familles_sans_telephone > 0 && (
                <DataAlert title={t('admin.alerts.familiesNoPhone', { n: s.familles_sans_telephone })} actionLabel={t('admin.alerts.show')} onAction={() => navigate('/families?filtre=sans-telephone')}>
                  {t('admin.alerts.familiesNoPhoneHint')}
                </DataAlert>
              )}
              {s.eleves_sans_famille > 0 && (
                <DataAlert title={t('admin.alerts.studentsNoFamily', { n: s.eleves_sans_famille })} actionLabel={t('admin.alerts.show')} onAction={() => navigate('/students?filtre=sans-famille')}>
                  {t('admin.alerts.studentsNoFamilyHint')}
                </DataAlert>
              )}
              {s.familles_sans_enfant > 0 && (
                <DataAlert title={t('admin.alerts.familiesNoChild', { n: s.familles_sans_enfant })} actionLabel={t('admin.alerts.show')} onAction={() => navigate('/families?filtre=sans-enfant')}>
                  {t('admin.alerts.familiesNoChildHint')}
                </DataAlert>
              )}
              <div className="grid gap-4 lg:grid-cols-2">
                <Card>
                  <BarChart title={t('admin.chartPayments')} tick={euroCourt}
                    points={s.encaissements_par_mois.map((m) => ({ label: formatMonth(m.mois), value: m.total_cents, display: formatCents(m.total_cents) }))} />
                </Card>
                <Card>
                  <LineChart title={t('admin.chartAttendance')} tick={(v) => `${v} %`}
                    points={s.presence_par_semaine.map((p) => ({ label: formatDayMonth(p.semaine), value: p.taux, display: `${String(p.taux).replace('.', ',')} %` }))} />
                </Card>
              </div>
            </>
          )}
        </Async>
      </div>
    </>
  )
}

// ---------------------------------------------------------------- Validation
type Filtre = 'all' | 'famille' | 'professeur'

export function ValidationPage() {
  const me = useSession()
  const toast = useToast()
  const [onglet, setOnglet] = useState<'pending' | 'decided'>('pending')
  const [filtre, setFiltre] = useState<Filtre>('all')
  const [selection, setSelection] = useState<Set<string>>(new Set())
  const [groupe, setGroupe] = useState(false)
  const changes = usePendingChanges(onglet)
  const classes = useAllClasses()
  const families = useFamiliesLite()
  const review = useReviewChangeRequest()

  const visibles = (changes.data ?? []).filter((r) => filtre === 'all' || r.role_auteur === filtre)
  const decide = async (id: string, d: 'APPROUVE' | 'REJETE', comment?: string, patch?: Record<string, unknown>) => {
    try {
      await review(id, d, comment, patch)
      haptic.success()
      setSelection((s) => { const n = new Set(s); n.delete(id); return n })
      toast.show(d === 'APPROUVE' ? 'Demande validée.' : 'Demande refusée.', { tone: d === 'APPROUVE' ? 'success' : 'info' })
    } catch (e) {
      haptic.error()
      toast.show((e as Error).message, { tone: 'error' })
    }
  }
  async function validerSelection() {
    setGroupe(true)
    let ok = 0
    for (const id of selection) {
      try { await review(id, 'APPROUVE'); ok++ } catch (e) { toast.show((e as Error).message, { tone: 'error' }) }
    }
    setSelection(new Set()); setGroupe(false)
    if (ok) { haptic.success(); toast.show(`${ok} demande(s) validée(s).`) }
  }

  return (
    <>
      <TopBar title={t('admin.validationTitle')} />
      <div className="mx-auto lg:mx-0 max-w-3xl space-y-4 px-4 lg:px-8">
        {(me.role === 'admin' || me.role === 'secretariat') && onglet === 'pending' && <><PaiementsLibres /><DemandesAcces /><VirementsAValider /></>}
        <div className="flex flex-wrap items-center gap-2">
          <Segmented label="Onglet" value={onglet} onChange={(v) => { setOnglet(v); setSelection(new Set()) }} options={[
            { value: 'pending', label: t('admin.pendingTab'), count: onglet === 'pending' ? changes.data?.length : undefined },
            { value: 'decided', label: t('admin.historyTab') },
          ]} />
          <Segmented label="Filtre" value={filtre} onChange={setFiltre} options={[
            { value: 'all', label: t('admin.filters.all') },
            { value: 'famille', label: t('admin.filters.famille') },
            { value: 'professeur', label: t('admin.filters.professeur') },
          ]} />
        </div>
        <Async {...changes} onRetry={() => void changes.mutate()} skeleton={<ListSkeleton rows={3} height="h-40" />}
          isEmpty={() => visibles.length === 0} empty={<EmptyState icon={CheckCheck} title={t('admin.empty')} />}>
          {() => (
            <div className="space-y-3">
              {visibles.map((r) => (
                <ChangeRequestCard key={r.id} request={r} classes={classes.data ?? []} families={families.data ?? []}
                  readOnly={me.impersonating} selected={selection.has(r.id)}
                  onSelect={(v) => setSelection((s) => { const n = new Set(s); if (v) n.add(r.id); else n.delete(r.id); return n })}
                  onDecide={(d, c, p) => decide(r.id, d, c, p)} />
              ))}
            </div>
          )}
        </Async>
      </div>
      {selection.size > 0 && (
        <ActionBar>
          <div className="contents">
            <Button variant="secondary" size="lg" onClick={() => setSelection(new Set())}>{t('common.cancel')}</Button>
            <Button size="lg" className="flex-1 !bg-success !text-white" disabled={groupe} onClick={() => void validerSelection()}>
              <CheckCheck aria-hidden size={20} />{t('admin.approveSelected', { n: selection.size })}
            </Button>
          </div>
        </ActionBar>
      )}
    </>
  )
}

// -------------------------------------------------------------- Utilisateurs
function useFilteredProfiles(includeAdmin: boolean) {
  const profiles = useProfiles()
  const [q, setQ] = useState('')
  const [role, setRole] = useState<Role | 'all'>('all')
  const list = useMemo(() => (profiles.data ?? []).filter((p) => p.actif && (includeAdmin || p.role !== 'admin')
    && (role === 'all' || p.role === role)
    && correspond(q, p.prenom, p.nom, p.email, p.famille, p.telephone)), [profiles.data, q, role, includeAdmin])
  const filtres = (
    <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
      <div className="relative flex-1">
        <Search aria-hidden size={18} className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-muted" />
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nom, e-mail, famille…" aria-label={t('common.search')} className={`${inputClass} ps-10`} />
      </div>
      <Segmented label="Rôle" value={role} onChange={setRole} className="max-w-full" options={[
        { value: 'all', label: t('common.all') },
        { value: 'professeur', label: t('roles.professeur') },
        { value: 'famille', label: t('roles.famille') },
        { value: 'secretariat', label: t('roles.secretariat') },
        ...(includeAdmin ? [{ value: 'admin' as const, label: t('roles.admin') }] : []),
      ]} />
    </div>
  )
  return { profiles, list, filtres }
}

// ----------------------------------------------------------------- Mode test
export function ImpersonatePage() {
  const { impersonate } = useAuth()
  const navigate = useNavigate()
  const toast = useToast()
  const { profiles, list, filtres } = useFilteredProfiles(false)
  return (
    <>
      <TopBar title={t('impersonation.title')} subtitle={t('impersonation.intro')} />
      <div className="mx-auto lg:mx-0 max-w-4xl space-y-4 px-4 lg:px-8">
        {filtres}
        <Async {...profiles} onRetry={() => void profiles.mutate()} skeleton={<ListSkeleton rows={8} />}>
          {() => (
            <ul className="divide-y divide-line overflow-hidden rounded-2xl bg-surface ring-1 ring-line">
              {list.map((p) => (
                <li key={p.id} className="flex min-h-16 items-center gap-3 px-4 py-2">
                  <Avatar prenom={p.prenom} nom={p.nom} />
                  <div className="min-w-0 flex-1">
                    <div className="break-words font-medium">{p.prenom} {p.nom}</div>
                    <div className="break-words text-sm text-muted">{t(`roles.${p.role}`)}{p.famille && ` · famille ${p.famille}`}</div>
                  </div>
                  <Button variant="accent" size="sm" onClick={async () => {
                    try { await impersonate(p.id); navigate('/', { replace: true }) } catch (e) { toast.show((e as Error).message, { tone: 'error' }) }
                  }}><Eye aria-hidden size={16} /><span className="hidden sm:inline">{t('impersonation.viewAs')}</span></Button>
                </li>
              ))}
            </ul>
          )}
        </Async>
      </div>
    </>
  )
}
