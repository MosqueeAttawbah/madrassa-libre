import { NoticeBadge } from '../../components/shared/NoticeRgpd'
import { useNotice } from '../../lib/hooks/inscriptions'
import { Banknote, BadgeCheck, Download, FileText, Pencil, Plus, Search, Users } from 'lucide-react'
import { sansCotisation } from '../../lib/exemption'
import { doublonsEleves, paiementASignaler, useEncaisseurs } from '../../lib/encaisseurs'
import { useMemo, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { FamilyForm } from '../../components/admin/FamilyForm'
import { StudentForm } from '../../components/admin/StudentForm'
import { BottomSheet } from '../../components/ui/BottomSheet'
import { DataAlert } from '../../components/ui/DataAlert'
import { api } from '../../lib/api'
import { CallParentButton } from '../../components/teacher/CallParentButton'
import { FamilyBalanceTable, exportBalancesCsv } from '../../components/secretariat/FamilyBalanceTable'
import { PaymentForm } from '../../components/secretariat/PaymentForm'
import { PaymentsTable } from '../../components/secretariat/PaymentsTable'
import { ReceiptPreview } from '../../components/secretariat/ReceiptPreview'
import { ReminderComposer } from '../../components/secretariat/ReminderComposer'
import { VirementsFamille } from '../../components/secretariat/Virements'
import { TuitionSummary } from '../../components/family/TuitionSummary'
import { TopBar } from '../../components/shell/TopBar'
import { Avatar } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { inputClass } from '../../components/ui/Field'
import { Card } from '../../components/ui/PressableCard'
import { Segmented } from '../../components/ui/Segmented'
import { StatTile } from '../../components/ui/StatTile'
import { Async, EmptyState, ListSkeleton, Skeleton } from '../../components/ui/States'
import { useToast } from '../../components/ui/Toast'
import { formatCents } from '../../lib/format'
import { genreClass } from '../../lib/genre'
import { t } from '../../lib/i18n'
import { haptic } from '../../lib/native/haptics'
import {
  usePendingDeletions, useCreatePayment, useValidateOnlinePayment, useFamily, useFamilyBalances, usePayments, useStudentsLite, useVirementActions,
} from '../../lib/hooks/finance'
import { useParametres, useSession } from '../../lib/hooks/session'
import { enfantsParFamille, familleCorrespond } from '../../lib/search'
import { useFamiliesLite } from '../../lib/hooks/admin'
import { useSaveFamily, useSaveStudent, useStudentsAdmin } from '../../lib/hooks/management'
import { useAllClasses } from '../../lib/hooks/teacher'
import type { Payment, StudentAdmin } from '../../lib/types'


// ---------------------------------------------------------------- Paiements
export function PaymentsPage() {
  const me = useSession()
  const toast = useToast()
  const [params] = useSearchParams()
  const { data: p } = useParametres()
  const balances = useFamilyBalances()
  const students = useStudentsLite()
  const recent = usePayments(undefined, 15)
  const tous = usePayments()
  const encaisseurs = useEncaisseurs()
  const aSignaler = (tous.data ?? []).filter((x) => paiementASignaler(x, encaisseurs))
  // Paiements en ligne (HelloAsso, PayPal) arrivés automatiquement : contrôlés puis validés par l'admin ou le secrétariat
  const aValider = (tous.data ?? []).filter((x) => x.a_valider && !x.annule)
  const valider = useValidateOnlinePayment()
  const [validation, setValidation] = useState<string | null>(null)
  const create = useCreatePayment()
  const virements = useVirementActions()
  const suppressions = usePendingDeletions()
  const enSuppression = new Set((suppressions.data ?? []).map((d) => d.payment_id))
  const [recu, setRecu] = useState<Payment | null>(null)
  const nomFamille = (id: string) => balances.data?.find((f) => f.family_id === id)?.nom_famille ?? '—'

  return (
    <>
      <TopBar title={t('payments.title')} subtitle={p && `Année ${p.annee_courante}`} />
      <div className="mx-auto lg:mx-0 grid max-w-6xl gap-5 px-4 lg:grid-cols-[minmax(0,26rem)_1fr] lg:px-8">
        {aSignaler.length > 0 && (
          <div className="lg:col-span-2">
            <DataAlert title={`${aSignaler.length} paiement${aSignaler.length > 1 ? 's' : ''} non reçu${aSignaler.length > 1 ? 's' : ''} par un responsable habilité`}>
              Un paiement doit être reçu par {encaisseurs.join(', ')} :
              <ul className="mt-1 list-disc ps-5">
                {aSignaler.slice(0, 30).map((x) => (
                  <li key={x.id}><Link className="text-primary underline-offset-2 hover:underline" to={`/families/${x.family_id}`}>{nomFamille(x.family_id)}</Link> — {formatCents(x.montant_cents)} le {new Date(x.date_paiement).toLocaleDateString('fr-FR')} · reçu par « {x.encaisse_par_nom} »</li>
                ))}
              </ul>
            </DataAlert>
          </div>
        )}
        {aValider.length > 0 && (
          <Card className="space-y-2 ring-1 ring-warning lg:col-span-2">
            <h2 className="flex items-center gap-2 font-semibold"><BadgeCheck aria-hidden size={18} className="text-warning" />
              {aValider.length} paiement{aValider.length > 1 ? 's' : ''} en ligne à valider</h2>
            <p className="text-sm text-muted">Arrivés automatiquement (HelloAsso, PayPal) et déjà comptés dans le solde des familles.
              Vérifiez-les sur le compte HelloAsso ou PayPal de l'association, puis validez. En cas d'erreur, ouvrez le reçu pour le supprimer.</p>
            <ul className="divide-y divide-line">
              {aValider.map((x) => (
                <li key={x.id} className="flex flex-wrap items-center gap-3 py-2">
                  <button className="min-w-0 flex-1 text-start" onClick={() => setRecu(x)}>
                    <span className="font-medium">{nomFamille(x.family_id)}</span> — <span className="font-semibold tabular-nums">{formatCents(x.montant_cents)}</span>
                    <span className="block text-xs text-muted">{t(`payments.methods.${x.mode_paiement}`)} · {new Date(x.date_paiement).toLocaleDateString('fr-FR')} · {x.reference_recu}{x.commentaire && ` · ${x.commentaire}`}</span>
                  </button>
                  <Button size="sm" disabled={me.impersonating || validation === x.id} onClick={async () => {
                    setValidation(x.id)
                    try { await valider(x.id); haptic.success(); toast.show(`Paiement de ${formatCents(x.montant_cents)} validé.`) }
                    catch (e) { toast.show((e as Error).message, { tone: 'error' }) }
                    finally { setValidation(null) }
                  }}><BadgeCheck aria-hidden size={16} />Valider</Button>
                </li>
              ))}
            </ul>
          </Card>
        )}
        <Card>
          <Async data={balances.data} error={balances.error} isLoading={balances.isLoading} onRetry={() => void balances.mutate()}
            skeleton={<ListSkeleton rows={5} height="h-12" />}>
            {(fams) => p && (
              <PaymentForm families={fams} students={students.data ?? []} annee={p.annee_courante}
                defaultReceiver={`${me.prenom ?? ''} ${me.nom}`.trim()} initialFamilyId={params.get('famille') ?? undefined}
                disabled={me.impersonating}
                onVirementMensuel={async (v) => {
                  try {
                    const jour = Number(v.date_debut.slice(8, 10))
                    await virements.save({ family_id: v.family_id, montant_cents: v.montant_cents, jour, date_debut: v.date_debut, titulaire: null, note: null })
                    haptic.success()
                    toast.show(`Virement mensuel de ${formatCents(v.montant_cents)} enregistré (le ${jour} de chaque mois) : les mois à confirmer sont dans « Validation ».`, { duration: 8000 })
                    return true
                  } catch (e) { toast.show((e as Error).message, { tone: 'error' }); return false }
                }}
                onSubmit={async (input) => {
                  try {
                    const pay = await create(input)
                    haptic.success()
                    toast.show(t('payments.saved', { amount: formatCents(pay.montant_cents), ref: pay.reference_recu }),
                      { action: { label: t('payments.showReceipt'), onClick: () => setRecu(pay) }, duration: 8000 })
                    return true
                  } catch (e) {
                    haptic.error()
                    toast.show((e as Error).message, { tone: 'error' })
                    return false
                  }
                }} />
            )}
          </Async>
        </Card>

        <Card className="!p-0">
          <h2 className="border-b border-line p-4 font-semibold">{t('payments.recent')}</h2>
          <Async {...recent} onRetry={() => void recent.mutate()} skeleton={<div className="p-4"><ListSkeleton rows={6} height="h-10" /></div>}
            isEmpty={(d) => d.length === 0} empty={<div className="p-4"><EmptyState icon={Banknote} title={t('tuition.noPayment')} /></div>}>
            {(list) => <PaymentsTable payments={list} familyName={nomFamille} onReceipt={setRecu} enSuppression={enSuppression} />}
          </Async>
        </Card>
      </div>
      <ReceiptPreview payment={recu && ((tous.data ?? []).find((x) => x.id === recu.id) ?? recu)} family={balances.data?.find((f) => f.family_id === recu?.family_id)}
        etablissement={p?.nom_etablissement ?? ''} onOpenChange={(o) => !o && setRecu(null)}
        manage={{ families: balances.data, canWrite: !me.impersonating }} />
    </>
  )
}

// ----------------------------------------------------------------- Familles
type Filtre = 'all' | 'late' | 'settled' | 'sans-enfant' | 'sans-telephone'
const sansTel = (f: { resp1_tel: string | null; resp2_tel: string | null }) => !f.resp1_tel?.trim() && !f.resp2_tel?.trim()

export function FamiliesPage() {
  const balances = useFamilyBalances()
  const students = useStudentsLite()
  const [params, setParams] = useSearchParams()
  const filtre = (params.get('filtre') as Filtre | null) ?? 'all'
  const setFiltre = (v: Filtre) => setParams(v === 'all' ? {} : { filtre: v }, { replace: true })
  const [q, setQ] = useState('')
  const rows = useMemo(() => {
    const enfants = enfantsParFamille(students.data ?? [])
    return (balances.data ?? []).filter((f) =>
      (filtre === 'all' || (filtre === 'sans-enfant' ? f.nb_eleves === 0 : filtre === 'sans-telephone' ? sansTel(f) : filtre === 'late' ? f.solde_cents > 0 : f.solde_cents <= 0))
      && familleCorrespond(q, f, enfants.get(f.family_id)))
  }, [balances.data, students.data, filtre, q])
  const all = balances.data ?? []
  const sansEnfant = all.filter((f) => f.nb_eleves === 0).length
  const sansNumero = all.filter((f) => f.nb_eleves > 0 && sansTel(f)).length
  const totaux = all.reduce((a, f) => ({ du: a.du + f.total_du_cents, regle: a.regle + f.total_regle_cents, reste: a.reste + Math.max(0, f.solde_cents) }), { du: 0, regle: 0, reste: 0 })
  const saveFamily = useSaveFamily()
  const familiesLite = useFamiliesLite()
  const elevesAdmin = useStudentsAdmin()
  const doublons = useMemo(() => doublonsEleves(elevesAdmin.data ?? []), [elevesAdmin.data])
  const classesToutes = useAllClasses()
  const nomsClasses = (ids: string[]) => ids.map((c) => classesToutes.data?.find((x) => x.id === c)?.nom_classe).filter(Boolean).join(', ') || 'sans classe'
  const navigate = useNavigate()
  const toast = useToast()
  const [creation, setCreation] = useState(false)

  return (
    <>
      <TopBar title={t('families.title')}
        actions={
          <span className="me-1 flex gap-2">
            <span className="hidden lg:block"><Button variant="secondary" size="sm" onClick={() => exportBalancesCsv(rows)}><Download aria-hidden size={16} />{t('families.exportCsv')}</Button></span>
            <Button size="sm" onClick={() => setCreation(true)}><Plus aria-hidden size={18} /><span className="hidden sm:inline">{t('admin.families.new')}</span></Button>
          </span>
        } />
      <BottomSheet open={creation} onOpenChange={setCreation} title={t('admin.families.new')}>
        {creation && (
          <FamilyForm existing={familiesLite.data ?? []} classes={classesToutes.data ?? []} onSubmit={async (input, enfants) => {
            const f = await saveFamily(input, enfants)
            haptic.success(); setCreation(false)
            toast.show(f.enfantsNonCrees.length
              ? `Famille ${f.code_famille} créée, mais enfant(s) non créé(s) : ${f.enfantsNonCrees.join(', ')}. Ajoutez-les depuis la fiche.`
              : `Famille ${f.nom_famille} (${f.code_famille}) créée${enfants.length ? ` avec ${enfants.length} enfant(s)` : ''}.`,
              f.enfantsNonCrees.length ? { tone: 'error', duration: 8000 } : undefined)
            navigate(`/families/${f.id}`)
          }} />
        )}
      </BottomSheet>
      <div className="mx-auto lg:mx-0 max-w-6xl space-y-4 px-4 lg:px-8">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatTile label={t('tuition.due')} value={formatCents(totaux.du)} />
          <StatTile label={t('tuition.paid')} value={formatCents(totaux.regle)} tone="success" />
          <StatTile label={t('admin.kpi.outstanding')} value={formatCents(totaux.reste)} tone="danger" />
          <StatTile label={t('families.filters.late')} value={String(all.filter((f) => f.solde_cents > 0).length)} tone="warning" />
        </div>
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
          <div className="relative flex-1">
            <Search aria-hidden size={18} className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-muted" />
            <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('payments.pickFamily')}
              aria-label={t('common.search')} className={`${inputClass} ps-10`} />
          </div>
          <Segmented label="Filtre" value={filtre} onChange={setFiltre} options={[
            { value: 'all', label: t('families.filters.all'), count: all.length },
            { value: 'late', label: t('families.filters.late'), count: all.filter((f) => f.solde_cents > 0).length },
            { value: 'settled', label: t('families.filters.settled'), count: all.filter((f) => f.solde_cents <= 0).length },
            { value: 'sans-enfant', label: t('families.filters.noChild'), count: sansEnfant },
            { value: 'sans-telephone', label: t('families.filters.noPhone'), count: sansNumero },
          ]} />
        </div>
        {doublons.length > 0 && (
          <DataAlert title={`${doublons.length} élève${doublons.length > 1 ? 's' : ''} probablement en double`}>
            À corriger : garder la bonne fiche et supprimer (archiver) l'autre.
            <ul className="mt-1 list-disc ps-5">
              {doublons.map(([a, b]) => (
                <li key={a.id + b.id}>
                  {[a, b].map((s, i) => (
                    <span key={s.id}>{i > 0 && ' / '}
                      {s.family_id ? <Link className="text-primary underline-offset-2 hover:underline" to={`/families/${s.family_id}`}>{s.prenom} {s.nom}</Link> : <>{s.prenom} {s.nom}</>}
                      {' '}({nomsClasses(s.class_ids)}{s.family_id ? '' : ', sans famille'})
                    </span>
                  ))}
                </li>
              ))}
            </ul>
          </DataAlert>
        )}
        {sansNumero > 0 && filtre !== 'sans-telephone' && (
          <DataAlert title={t('admin.alerts.familiesNoPhone', { n: sansNumero })} actionLabel={t('admin.alerts.show')} onAction={() => setFiltre('sans-telephone')}>
            {t('admin.alerts.familiesNoPhoneHint')}
          </DataAlert>
        )}
        {sansEnfant > 0 && filtre !== 'sans-enfant' && (
          <DataAlert title={t('admin.alerts.familiesNoChild', { n: sansEnfant })} actionLabel={t('admin.alerts.show')} onAction={() => setFiltre('sans-enfant')}>
            {t('admin.alerts.familiesNoChildHint')}
          </DataAlert>
        )}
        <div className="lg:overflow-hidden lg:rounded-2xl lg:bg-surface lg:ring-1 lg:ring-line">
          <Async {...balances} onRetry={() => void balances.mutate()} skeleton={<ListSkeleton rows={8} />}
            isEmpty={() => rows.length === 0} empty={<EmptyState icon={Users} title="Aucune famille ne correspond." />}>
            {() => <FamilyBalanceTable rows={rows} />}
          </Async>
        </div>
      </div>
    </>
  )
}

// ------------------------------------------------------------- Fiche famille
export function FamilyDetailPage() {
  const { familyId = '' } = useParams()
  const me = useSession()
  const { data: p } = useParametres()
  const encaisseurs = useEncaisseurs()
  const toast = useToast()
  const family = useFamily(familyId)
  const students = useStudentsAdmin()
  const kids = { ...students, data: students.data?.filter((s) => s.family_id === familyId) }
  const classes = useAllClasses()
  const families = useFamiliesLite()
  const saveFamily = useSaveFamily()
  const saveStudent = useSaveStudent()
  const [edition, setEdition] = useState<'famille' | { eleve?: StudentAdmin } | null>(null)
  const navigate = useNavigate()
  const actifs = kids.data?.filter((s) => s.statut === 'ACTIF').length
  async function supprimer() {
    if (!window.confirm(t('admin.alerts.confirmDeleteFamily'))) return
    try { await api.deleteFamily(familyId); void balances.mutate(); toast.show(t('admin.alerts.familyDeleted'), { tone: 'info' }); navigate('/families') }
    catch (e) { toast.show((e as Error).message, { tone: 'error' }) }
  }
  const balances = useFamilyBalances()
  const payments = usePayments(familyId)
  const suppressions = usePendingDeletions()
  const enSuppression = new Set((suppressions.data ?? []).map((d) => d.payment_id))
  const [recu, setRecu] = useState<Payment | null>(null)
  const balance = balances.data?.find((b) => b.family_id === familyId)
  const f = family.data
  const notice = useNotice(familyId || null)

  return (
    <>
      <TopBar title={f ? `Famille ${f.nom_famille}` : '…'} back="/families" subtitle={f?.adresse_postale ?? undefined}
        actions={<><Link to={`/families/${familyId}/fiche`} className="pressable me-1 inline-flex min-h-11 items-center gap-2 rounded-xl bg-surface px-3 text-sm font-semibold text-primary ring-1 ring-line"><FileText aria-hidden size={16} /><span className="hidden sm:inline">{t('fiche.title')}</span></Link><Link to={`/payments?famille=${familyId}`} className="pressable me-1 inline-flex min-h-11 items-center gap-2 rounded-xl bg-primary px-3 text-sm font-semibold text-primary-ink"><Banknote aria-hidden size={16} /><span className="hidden sm:inline">{t('payments.submit')}</span></Link></>} />
      <div className="mx-auto lg:mx-0 grid max-w-6xl gap-4 px-4 lg:grid-cols-2 lg:px-8">
        {notice.data && <div className="lg:col-span-2"><NoticeBadge notice={notice.data} /></div>}
        {actifs === 0 && (
          <div className="lg:col-span-2">
            <DataAlert title={t('admin.alerts.familyNoChild')} actionLabel={me.role === 'admin' && !me.impersonating ? t('admin.alerts.deleteFamily') : undefined} onAction={() => void supprimer()}>
              {t('admin.alerts.familiesNoChildHint')}
            </DataAlert>
          </div>
        )}
        <div className="space-y-4">
          <Card className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-semibold">{t('families.guardians')}</h2>
              {f && !me.impersonating && <Button variant="ghost" size="sm" onClick={() => setEdition('famille')}><Pencil aria-hidden size={16} />{t('admin.families.edit')}</Button>}
            </div>
            {f?.code_famille && <p className="text-xs text-muted">{t('admin.forms.familyCode')} : <span className="font-mono">{f.code_famille}</span></p>}
            {family.isLoading && !f ? <Skeleton className="h-28" /> : f && (
              <>
                {f.resp1_tel && <CallParentButton prenom={f.resp1_prenom} nom={f.resp1_nom !== f.nom_famille ? f.resp1_nom : null} lien={f.resp1_lien} precision={f.resp1_lien_precision} tel={f.resp1_tel} />}
                {f.resp2_tel && <CallParentButton prenom={f.resp2_prenom} nom={f.resp2_nom !== f.nom_famille ? f.resp2_nom : null} lien={f.resp2_lien} precision={f.resp2_lien_precision} tel={f.resp2_tel} />}
                {f.tel_domicile && <CallParentButton prenom="Domicile" nom={null} lien={null} tel={f.tel_domicile} />}
                {f.email_principal && <a href={`mailto:${f.email_principal}`} className="block text-sm text-primary underline-offset-2 hover:underline">{f.email_principal}</a>}
                {f.email_secondaire && <a href={`mailto:${f.email_secondaire}`} className="block text-sm text-primary underline-offset-2 hover:underline">{f.email_secondaire}</a>}
              </>
            )}
          </Card>
          <Card>
            <div className="mb-2 flex items-center justify-between gap-2">
              <h2 className="font-semibold">{t('families.pupils')}</h2>
              {!me.impersonating && <Button variant="ghost" size="sm" onClick={() => setEdition({})}><Plus aria-hidden size={16} />{t('admin.families.addChild')}</Button>}
            </div>
            <Async {...kids} onRetry={() => void students.mutate()} skeleton={<ListSkeleton rows={2} height="h-12" />}
              isEmpty={(d) => d.length === 0} empty={<p className="text-sm text-muted">Aucun enfant inscrit.</p>}>
              {(list) => (
                <ul className="divide-y divide-line">
                  {list.map((s) => {
                    const exemptee = s.statut === 'ACTIF' && sansCotisation(s.class_ids, classes.data)
                    return (
                    <li key={s.id}>
                      <button onClick={() => setEdition({ eleve: s })} disabled={me.impersonating}
                        title={exemptee ? 'Non soumis à cotisation' : undefined}
                        className={`flex min-h-14 w-full items-center gap-3 text-start ${s.statut === 'ARCHIVE' ? 'opacity-50' : exemptee ? 'rounded-xl bg-surface-2 px-2 opacity-60 grayscale' : ''}`}>
                        <Avatar prenom={s.prenom} nom={s.nom} size={36} />
                        <span className="min-w-0 flex-1">
                          <span className={`block font-medium ${genreClass(s.genre)}`}>{s.prenom} {s.nom}
                            {exemptee && <span className="ms-2 inline-block rounded-full bg-line px-2 py-0.5 align-middle text-[11px] font-semibold text-muted">Non soumis à cotisation</span>}
                          </span>
                          <span className="block break-words text-xs text-muted">
                            {s.statut === 'ARCHIVE' ? t('admin.forms.archived') : s.class_ids.map((c) => classes.data?.find((x) => x.id === c)?.nom_classe).filter(Boolean).join(', ') || t('admin.students.noClass')}
                          </span>
                        </span>
                        {s.date_naissance && <span className="text-sm text-muted">{new Date().getFullYear() - Number(s.date_naissance.slice(0, 4))} ans</span>}
                        <Pencil aria-hidden size={14} className="text-muted" />
                      </button>
                    </li>
                    )
                  })}
                </ul>
              )}
            </Async>
          </Card>
        </div>
        <div className="space-y-4">
          {(payments.data ?? []).some((x) => paiementASignaler(x, encaisseurs)) && (
            <DataAlert title="Paiement non reçu par un responsable habilité">
              {(payments.data ?? []).filter((x) => paiementASignaler(x, encaisseurs)).map((x) => `${formatCents(x.montant_cents)} du ${new Date(x.date_paiement).toLocaleDateString('fr-FR')} reçu par « ${x.encaisse_par_nom} »`).join(' ; ')}
              {' '}— doit être reçu par {encaisseurs.join(', ')}.
            </DataAlert>
          )}
          {balance ? <TuitionSummary balance={balance} /> : <Skeleton className="h-48" />}
          <VirementsFamille familyId={familyId} />
          <Card className="!p-0">
            <h2 className="border-b border-line p-4 font-semibold">{t('tuition.history')}</h2>
            <Async {...payments} onRetry={() => void payments.mutate()} skeleton={<div className="p-4"><ListSkeleton rows={3} height="h-10" /></div>}
              isEmpty={(d) => d.length === 0} empty={<p className="p-4 text-sm text-muted">{t('tuition.noPayment')}</p>}>
              {(list) => <PaymentsTable payments={list} onReceipt={setRecu} enSuppression={enSuppression} />}
            </Async>
          </Card>
        </div>
      </div>
      <ReceiptPreview payment={recu && ((payments.data ?? []).find((x) => x.id === recu.id) ?? recu)} family={balance} etablissement={p?.nom_etablissement ?? ''} onOpenChange={(o) => !o && setRecu(null)}
        manage={{ families: balances.data, canWrite: !me.impersonating }} />
      <BottomSheet open={!!edition} onOpenChange={(o) => !o && setEdition(null)}
        title={edition === 'famille' ? t('admin.families.edit') : edition?.eleve ? `${edition.eleve.prenom} ${edition.eleve.nom}` : t('admin.families.addChild')}
        description={f ? `Famille ${f.nom_famille}` : undefined}>
        {edition === 'famille' && f && (
          <FamilyForm family={f} existing={families.data ?? []} onSubmit={async (input) => { await saveFamily(input); haptic.success(); setEdition(null); toast.show('Fiche enregistrée.') }} />
        )}
        {edition && edition !== 'famille' && (
          <StudentForm student={edition.eleve} familyId={familyId} families={families.data ?? []} classes={classes.data ?? []}
            onSubmit={async (input, ids) => { await saveStudent(input, ids); haptic.success(); setEdition(null); toast.show(`${input.prenom} enregistré(e) — cotisation recalculée.`) }} />
        )}
      </BottomSheet>
    </>
  )
}

// ------------------------------------------------------------------ Relances
export function RemindersPage() {
  const { data: p } = useParametres()
  const balances = useFamilyBalances()
  return (
    <>
      <TopBar title={t('reminders.title')} subtitle={t('reminders.intro')} />
      <div className="mx-auto lg:mx-0 max-w-6xl px-4 lg:px-8">
        <Async {...balances} onRetry={() => void balances.mutate()} skeleton={<ListSkeleton rows={6} />}>
          {(rows) => <ReminderComposer families={rows} etablissement={p?.nom_etablissement ?? ''} />}
        </Async>
      </div>
    </>
  )
}
