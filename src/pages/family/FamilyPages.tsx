import { AlertCircle, CalendarCheck, ChevronRight, CreditCard, NotebookPen, PencilLine, ReceiptText, Wallet } from 'lucide-react'
import { useMemo, useState, type ReactNode } from 'react'
import { OnlinePaymentSheet } from '../../components/family/OnlinePaymentSheet'
import { AppAndroid } from '../../components/ui/AppAndroid'
import { Button } from '../../components/ui/Button'
import { useOnlinePayment } from '../../lib/hooks/onlinePayment'
import { Link } from 'react-router-dom'
import { AttendanceCalendar } from '../../components/family/AttendanceCalendar'
import { useSelectedChild } from '../../components/family/ChildContext'
import { ChildInfoSheet } from '../../components/family/ChildInfoSheet'
import { ChildSwitcher } from '../../components/family/ChildSwitcher'
import { ImportantInfoNote } from '../../components/shared/ImportantInfo'
import { ContactUpdateForm } from '../../components/family/ContactUpdateForm'
import { GradeCard, fmtNote, moyenne } from '../../components/family/GradeCard'
import { TuitionSummary } from '../../components/family/TuitionSummary'
import { ReinscriptionCard } from '../../components/family/ReinscriptionCard'
import { RequestStatusList } from '../../components/shared/RequestStatusList'
import { TopBar } from '../../components/shell/TopBar'
import { Badge } from '../../components/ui/Badge'
import { Card } from '../../components/ui/PressableCard'
import { StatTile } from '../../components/ui/StatTile'
import { Async, EmptyState, ErrorState, ListSkeleton, Skeleton } from '../../components/ui/States'
import { useToast } from '../../components/ui/Toast'
import { formatCents, formatDate, formatDayShort } from '../../lib/format'
import { genreClass } from '../../lib/genre'
import { t } from '../../lib/i18n'
import { useChildren, useChildrenAttendance, useChildrenGrades, useMyBalance, useMyFamily, useMyPayments } from '../../lib/hooks/family'
import { useParametres, useSession } from '../../lib/hooks/session'
import { useCreateChangeRequest, useMyRequests, useSetImportantInfo } from '../../lib/hooks/teacher'
import type { AttendanceRecord, Grade, Student } from '../../lib/types'

const TON_STATUT = { PRESENT: 'success', RETARD: 'warning', ABSENT_JUSTIFIE: 'info', ABSENT_NON_JUSTIFIE: 'danger' } as const

function useChildData<T extends { student_id: string }>(rows: T[] | undefined) {
  const { selected } = useSelectedChild()
  return useMemo(() => (rows ?? []).filter((r) => r.student_id === selected?.id), [rows, selected])
}

function tauxPresence(rs: AttendanceRecord[]) {
  if (!rs.length) return null
  return Math.round((100 * rs.filter((r) => r.statut === 'PRESENT' || r.statut === 'RETARD').length) / rs.length)
}

function ChildGuard({ children }: { children: ReactNode }) {
  const { children: kids, error, retry } = useSelectedChild()
  if (error && !kids) return <div className="px-4"><ErrorState error={error} onRetry={retry} /></div>
  return <>{children}</>
}

// ------------------------------------------------------------------ Accueil
export function FamilyHomePage() {
  const { selected } = useSelectedChild()
  const balance = useMyBalance()
  const att = useChildrenAttendance(60)
  const grades = useChildrenGrades()
  const absences = useChildData(att.data).filter((r) => r.statut !== 'PRESENT').slice(0, 4)
  const notes = useChildData(grades.data).slice(0, 3)
  const b = balance.data

  return (
    <>
      <TopBar title={selected ? selected.prenom : t('nav.home')} titleClass={genreClass(selected?.genre)} subtitle={b ? `Famille ${b.nom_famille}` : undefined} />
      <ChildSwitcher />
      <ChildGuard>
        <div className="mx-auto lg:mx-0 max-w-2xl space-y-4 px-4 pt-2 lg:px-8">
          <ReinscriptionCard />
          {b && b.solde_cents > 0 && (
            <Link to="/tuition" className="pressable flex items-center gap-3 rounded-2xl bg-warning-soft p-4 text-warning">
              <AlertCircle aria-hidden className="shrink-0" />
              <span className="flex-1 font-medium">{t('family.balanceAlert', { amount: formatCents(b.solde_cents) })}</span>
              <ChevronRight aria-hidden className="rtl:rotate-180" />
            </Link>
          )}

          <Card>
            <h2 className="mb-2 flex items-center gap-2 font-semibold"><CalendarCheck aria-hidden size={18} className="text-primary" />{t('family.lastAbsences')}</h2>
            {att.isLoading && !att.data ? <ListSkeleton rows={2} height="h-8" />
              : absences.length === 0 ? <p className="text-sm text-muted">{t('family.noAbsence')}</p>
              : (
                <ul className="divide-y divide-line">
                  {absences.map((r) => (
                    <li key={r.date_seance} className="flex items-center justify-between py-2 text-sm">
                      <span className="capitalize">{formatDayShort(r.date_seance)}</span>
                      <Badge tone={TON_STATUT[r.statut]}>{t(`status.${r.statut}`)}{r.minutes_retard ? ` · ${r.minutes_retard} min` : ''}</Badge>
                    </li>
                  ))}
                </ul>
              )}
          </Card>

          <Card>
            <h2 className="mb-2 flex items-center gap-2 font-semibold"><NotebookPen aria-hidden size={18} className="text-primary" />{t('family.lastGrades')}</h2>
            {grades.isLoading && !grades.data ? <ListSkeleton rows={2} height="h-8" />
              : notes.length === 0 ? <p className="text-sm text-muted">{t('grades.noEval')}</p>
              : (
                <ul className="divide-y divide-line">
                  {notes.map((g) => (
                    <li key={g.id} className="flex items-center justify-between gap-2 py-2 text-sm">
                      <span className="min-w-0 truncate">{g.intitule ?? g.matiere} <span className="text-muted">· {g.matiere}</span></span>
                      <span className="font-semibold tabular-nums">{g.note !== null ? `${fmtNote(g.note)}/${g.bareme}` : g.absent ? 'Absent(e)' : g.palier ? '—' : 'Non noté'}</span>
                    </li>
                  ))}
                </ul>
              )}
          </Card>
        </div>
      </ChildGuard>
    </>
  )
}

// ---------------------------------------------------------------- Présences
export function FamilyAttendancePage() {
  const { selected } = useSelectedChild()
  const att = useChildrenAttendance(365)
  const rows = useChildData(att.data)
  const taux = tauxPresence(rows)
  const retards = rows.filter((r) => r.statut === 'RETARD')
  return (
    <>
      <TopBar title={t('nav.attendance')} subtitle={selected && <span className={genreClass(selected.genre)}>{selected.prenom}</span>} />
      <ChildSwitcher />
      <ChildGuard>
        <div className="mx-auto lg:mx-0 max-w-2xl space-y-4 px-4 pt-2 lg:px-8">
          <div className="grid grid-cols-2 gap-3">
            <StatTile label={t('family.attendanceRate')} value={taux === null ? '—' : `${taux} %`} tone={taux !== null && taux < 80 ? 'danger' : 'success'} />
            <StatTile label={t('family.lates')} value={String(retards.length)} tone={retards.length ? 'warning' : 'default'}
              hint={retards.length ? `${retards.reduce((a, r) => a + (r.minutes_retard ?? 0), 0)} min au total` : undefined} />
          </div>
          <Card>
            <Async {...att} onRetry={() => void att.mutate()} skeleton={<Skeleton className="h-80" />}>
              {() => <AttendanceCalendar records={rows} />}
            </Async>
          </Card>
          {retards.length > 0 && (
            <Card>
              <h2 className="mb-2 font-semibold">{t('family.lates')}</h2>
              <ul className="divide-y divide-line text-sm">
                {retards.map((r) => (
                  <li key={r.date_seance} className="flex justify-between py-2">
                    <span className="capitalize">{formatDayShort(r.date_seance)}</span>
                    <span className="font-medium text-warning">{r.minutes_retard ? `${r.minutes_retard} min` : '—'}</span>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>
      </ChildGuard>
    </>
  )
}

// -------------------------------------------------------------------- Notes
export function FamilyGradesPage() {
  const { selected } = useSelectedChild()
  const grades = useChildrenGrades()
  const rows = useChildData(grades.data)
  const parMatiere = useMemo(() => {
    const m = new Map<string, Grade[]>()
    for (const g of rows) m.set(g.matiere, [...(m.get(g.matiere) ?? []), g])
    return [...m]
  }, [rows])
  const generale = moyenne(rows)
  return (
    <>
      <TopBar title={t('nav.grades')} subtitle={selected && <span className={genreClass(selected.genre)}>{selected.prenom}</span>} />
      <ChildSwitcher />
      <ChildGuard>
        <div className="mx-auto lg:mx-0 max-w-2xl space-y-4 px-4 pt-2 lg:px-8">
          <Async {...grades} onRetry={() => void grades.mutate()} skeleton={<ListSkeleton rows={3} height="h-32" />}
            isEmpty={() => rows.length === 0} empty={<EmptyState icon={NotebookPen} title={t('grades.noEval')} />}>
            {() => (
              <>
                {generale !== null && <StatTile label={t('grades.generalAverage')} value={`${fmtNote(generale)} / 20`} tone="accent" />}
                {parMatiere.map(([matiere, gs]) => <GradeCard key={matiere} matiere={matiere} grades={gs} />)}
              </>
            )}
          </Async>
        </div>
      </ChildGuard>
    </>
  )
}

// ---------------------------------------------------------------- Scolarité
export function FamilyTuitionPage() {
  const me = useSession()
  const balance = useMyBalance()
  const payments = useMyPayments()
  const enLigne = useOnlinePayment()
  const parametres = useParametres()
  const [payer, setPayer] = useState(false)
  const solde = balance.data?.solde_cents ?? 0
  const MESSAGES = { verification: ['info', 'online.checking'], paye: ['success', 'online.paid'], echeancier: ['success', 'online.firstTermPaid'], attente: ['info', 'online.pending'],
    annule: ['neutral', 'online.cancelled'], erreur: ['danger', 'online.error'] } as const
  return (
    <>
      <TopBar title={t('nav.tuition')} />
      <div className="mx-auto lg:mx-0 max-w-2xl space-y-4 px-4 lg:px-8">
        <Async {...balance} onRetry={() => void balance.mutate()} skeleton={<Skeleton className="h-48" />}
          isEmpty={(b) => b === null} empty={<EmptyState icon={Wallet} title={t('tuition.noPayment')} />}>
          {(b) => <TuitionSummary balance={b!} />}
        </Async>
        {enLigne.etat !== 'idle' && enLigne.etat !== 'redirection' && (
          <div role="status" className={`rounded-2xl p-4 text-sm font-medium ${({ info: 'bg-info-soft text-info', success: 'bg-success-soft text-success', neutral: 'bg-surface-2 text-ink', danger: 'bg-danger-soft text-danger' })[MESSAGES[enLigne.etat][0]]}`}>
            {t(MESSAGES[enLigne.etat][1])}
          </div>
        )}
        {solde > 0 && !me.impersonating && (parametres.data?.paiement_helloasso !== false || parametres.data?.paiement_paypal) && (
          <Button size="lg" block onClick={() => setPayer(true)}><CreditCard aria-hidden size={20} />{t('online.cta')}</Button>
        )}
        <OnlinePaymentSheet open={payer} onOpenChange={setPayer} soldeCents={solde}
          onPay={async (d, f) => { await enLigne.payer(d, f); setPayer(false) }} />
        <h2 className="pt-2 text-sm font-semibold text-muted">{t('tuition.history')}</h2>
        <Async {...payments} onRetry={() => void payments.mutate()} skeleton={<ListSkeleton rows={3} />}
          isEmpty={(d) => d.filter((p) => !p.annule).length === 0} empty={<EmptyState icon={ReceiptText} title={t('tuition.noPayment')} />}>
          {(list) => (
            <ul className="divide-y divide-line overflow-hidden rounded-2xl bg-surface ring-1 ring-line">
              {list.filter((p) => !p.annule).map((p) => (
                <li key={p.id} className="flex items-center gap-3 p-4">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-success-soft text-success"><ReceiptText aria-hidden size={18} /></span>
                  <div className="min-w-0 flex-1">
                    <div className="font-medium">{formatDate(p.date_paiement)} · {t(`payments.methods.${p.mode_paiement}`)}</div>
                    <div className="font-mono text-xs text-muted">{t('tuition.receipt', { ref: p.reference_recu })}</div>
                    {p.a_valider && <div className="text-xs text-warning">{t('online.validating')}</div>}
                  </div>
                  <span className="font-semibold tabular-nums">{formatCents(p.montant_cents)}</span>
                </li>
              ))}
            </ul>
          )}
        </Async>
      </div>
    </>
  )
}

// ------------------------------------------------------------------- Profil
/** « Mes enfants » : les parents vérifient l'identité de chaque enfant et signalent une allergie, un traitement… */
function MyChildren() {
  const me = useSession()
  const toast = useToast()
  const kids = useChildren()
  const requests = useMyRequests()
  const createRequest = useCreateChangeRequest()
  const setInfos = useSetImportantInfo()
  const [edition, setEdition] = useState<Student | null>(null)
  const enAttente = (id: string) => requests.data?.some((r) => r.statut === 'EN_ATTENTE' && r.table_cible === 'student' && r.record_id === id)
  return (
    <Card>
      <h2 className="font-semibold">{t('children.title')}</h2>
      <p className="mb-2 text-sm text-muted">{t('children.intro')}</p>
      {me.impersonating && <p className="mb-2 rounded-xl bg-info-soft p-2 text-xs text-info">Mode test (lecture seule) : seul un vrai compte famille peut modifier.</p>}
      <Async {...kids} onRetry={() => void kids.mutate()} skeleton={<ListSkeleton rows={2} height="h-16" />}
        isEmpty={(d) => d.length === 0} empty={<p className="text-sm text-muted">—</p>}>
        {(list) => (
          <ul className="divide-y divide-line">
            {list.map((c) => (
              <li key={c.id} className="space-y-2 py-3">
                <div className="flex items-center gap-3">
                  <div className="min-w-0 flex-1">
                    <div className={`break-words font-semibold ${genreClass(c.genre)}`}>{c.prenom} {c.nom}</div>
                    <div className="text-sm text-muted">
                      {c.date_naissance ? t('children.born', { date: formatDate(c.date_naissance) }) : t('children.noBirthDate')}
                    </div>
                    {enAttente(c.id) && <Badge tone="warning" className="mt-1">⏳ {t('children.pending')}</Badge>}
                  </div>
                  <Button variant="secondary" size="sm" onClick={() => setEdition(c)} disabled={me.impersonating}>
                    <PencilLine aria-hidden size={16} />{t('children.edit')}
                  </Button>
                </div>
                {c.infos_importantes ? <ImportantInfoNote texte={c.infos_importantes} /> : <p className="text-xs text-muted">{t('infos.none')}</p>}
              </li>
            ))}
          </ul>
        )}
      </Async>
      <ChildInfoSheet child={edition} open={!!edition} onOpenChange={(o) => !o && setEdition(null)} disabled={me.impersonating}
        onSave={async ({ eleve, infos }) => {
          if (infos !== null) await setInfos(edition!.id, infos)
          if (eleve) await createRequest({ kind: 'fiche', student_id: edition!.id, motif: '', eleve, famille: null })
          toast.show(eleve ? (infos !== null ? t('children.sentAndSaved') : t('children.sent')) : t('infos.saved'))
        }} />
    </Card>
  )
}

export function FamilyProfilePage() {
  const me = useSession()
  const toast = useToast()
  const family = useMyFamily()
  const requests = useMyRequests()
  const createRequest = useCreateChangeRequest()
  const enAttente = requests.data?.some((r) => r.statut === 'EN_ATTENTE' && r.table_cible === 'family')
  return (
    <>
      <TopBar title={t('nav.profile')} subtitle={t('family.contactIntro')} />
      <div className="mx-auto lg:mx-0 max-w-lg space-y-4 px-4 lg:px-8">
        <AppAndroid className="" />
        <MyChildren />
        {enAttente && <Badge tone="warning" className="!text-sm">⏳ {t('family.contactPending')}</Badge>}
        <Card>
          <Async {...family} onRetry={() => void family.mutate()} skeleton={<ListSkeleton rows={6} height="h-12" />}>
            {(f) => (
              <ContactUpdateForm family={f} disabled={me.impersonating}
                onSubmit={async (changes) => {
                  if (!Object.keys(changes).length) { toast.show(t('family.noChange'), { tone: 'info' }); return }
                  try {
                    await createRequest({ kind: 'contact', family_id: f.id, changes })
                    toast.show(t('family.contactSent'))
                  } catch (e) { toast.show((e as Error).message, { tone: 'error' }) }
                }} />
            )}
          </Async>
        </Card>
        {(requests.data?.length ?? 0) > 0 && <RequestStatusList requests={requests.data!} />}
      </div>
    </>
  )
}
