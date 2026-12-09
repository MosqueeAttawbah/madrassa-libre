import { InscriptionsLien } from '../../components/shared/InscriptionsLien'
import { GraduationCap, KeyRound, Pencil, Plus, Power, School, Search, ShieldCheck, Trash2, Users } from 'lucide-react'
import { useCallback, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { AccountForm } from '../../components/admin/AccountForm'
import { ClassForm, nomJour } from '../../components/admin/ClassForm'
import { CredentialCard } from '../../components/admin/CredentialCard'
import { StudentForm } from '../../components/admin/StudentForm'
import { TopBar } from '../../components/shell/TopBar'
import { Avatar, Badge } from '../../components/ui/Badge'
import { BottomSheet } from '../../components/ui/BottomSheet'
import { Button } from '../../components/ui/Button'
import { inputClass } from '../../components/ui/Field'
import { Card } from '../../components/ui/PressableCard'
import { Segmented } from '../../components/ui/Segmented'
import { Async, EmptyState, ListSkeleton } from '../../components/ui/States'
import { DataAlert } from '../../components/ui/DataAlert'
import { useToast } from '../../components/ui/Toast'
import { formatCents, parseAmountToCents } from '../../lib/format'
import { genreClass } from '../../lib/genre'
import { t } from '../../lib/i18n'
import { emailVersIdentifiant, motDePasseProvisoire } from '../../lib/identifiant'
import { haptic } from '../../lib/native/haptics'
import { correspond } from '../../lib/search'
import { useFamiliesLite, useProfiles } from '../../lib/hooks/admin'
import { useAccountActions, useBareme, useDeleteClass, useSaveBareme, useSaveClass, useSaveFamily, useSaveStudent, useStudentsAdmin } from '../../lib/hooks/management'
import { useParametres, useSession } from '../../lib/hooks/session'
import { useSetDirection } from '../../lib/hooks/schoolLife'
import { useAllClasses } from '../../lib/hooks/teacher'
import type { Classe, FamilleLite, FamilyInput, ProfileRow, Role, StudentAdmin, StatutProf } from '../../lib/types'

/** Prochain code famille libre : F001, F002… (suit le plus grand code « F + chiffres » existant). */
function prochainCodeFamille(familles: FamilleLite[]) {
  const max = familles.reduce((m, f) => Math.max(m, Number(/^F(\d+)$/i.exec(f.code_famille ?? '')?.[1] ?? 0)), 0)
  return `F${String(max + 1).padStart(3, '0')}`
}

function SearchInput({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  return (
    <div className="relative flex-1">
      <Search aria-hidden size={18} className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-muted" />
      <input type="search" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} aria-label={t('common.search')} className={`${inputClass} ps-10`} />
    </div>
  )
}

const age = (d: string | null) => (d ? `${Math.floor((Date.now() - new Date(d).getTime()) / 31_557_600_000)} ans` : '')

// ------------------------------------------------------------------- Élèves
const STATUTS: Record<StatutProf, string> = { PROFESSEUR: 'Professeur', USTADHA: 'Ustadha', STAGIAIRE: 'Stagiaire' }

export function StudentsPage() {
  const me = useSession()
  const toast = useToast()
  const students = useStudentsAdmin()
  const classes = useAllClasses()
  const families = useFamiliesLite()
  const save = useSaveStudent()
  const [q, setQ] = useState('')
  const [params, setParams] = useSearchParams()
  const statut = (params.get('filtre') as 'ACTIF' | 'ARCHIVE' | 'all' | 'sans-famille' | null) ?? 'ACTIF'
  const setStatut = (v: string) => setParams(v === 'ACTIF' ? {} : { filtre: v }, { replace: true })
  const [classe, setClasse] = useState('')
  const [edition, setEdition] = useState<{ student?: StudentAdmin } | null>(null)
  const nomClasse = (id: string) => classes.data?.find((c) => c.id === id)?.nom_classe ?? '?'
  // Recherche aussi par le nom des parents (ex. la mère porte un autre nom que l'enfant)
  const parents = useCallback((familyId: string | null) => {
    const f = families.data?.find((x) => x.id === familyId)
    return f ? [f.code_famille, f.resp1_prenom, f.resp1_nom, f.resp2_prenom, f.resp2_nom] : []
  }, [families.data])

  const list = useMemo(() => (students.data ?? []).filter((s) =>
    (statut === 'all' || (statut === 'sans-famille' ? s.statut === 'ACTIF' && !s.family_id : s.statut === statut))
    && (!classe || (classe === 'none' ? s.class_ids.length === 0 : s.class_ids.includes(classe)))
    && correspond(q, s.prenom, s.nom, s.famille, ...parents(s.family_id))), [students.data, statut, classe, q, parents])
  const all = students.data ?? []
  const sansFamille = all.filter((s) => s.statut === 'ACTIF' && !s.family_id).length

  return (
    <>
      <TopBar title={t('admin.students.title')} subtitle={`${all.filter((s) => s.statut === 'ACTIF').length} ${t('admin.students.active').toLowerCase()}`}
        actions={<Button size="sm" className="me-1" onClick={() => setEdition({})}><Plus aria-hidden size={18} /><span className="hidden sm:inline">{t('admin.students.new')}</span></Button>} />
      <InscriptionsLien />
      <div className="mx-auto max-w-5xl space-y-4 px-4 lg:mx-0 lg:px-8">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
          <SearchInput value={q} onChange={setQ} placeholder="Prénom, nom, famille…" />
          <select value={classe} onChange={(e) => setClasse(e.target.value)} aria-label={t('nav.classes')} className={`${inputClass} lg:w-56`}>
            <option value="">{t('admin.students.allClasses')}</option>
            {classes.data?.map((c) => <option key={c.id} value={c.id}>{c.nom_classe}</option>)}
            <option value="none">{t('admin.students.noClass')}</option>
          </select>
          <Segmented label="Statut" value={statut} onChange={setStatut} options={[
            { value: 'ACTIF', label: t('admin.students.active'), count: all.filter((s) => s.statut === 'ACTIF').length },
            { value: 'ARCHIVE', label: t('admin.students.archived'), count: all.filter((s) => s.statut === 'ARCHIVE').length },
            { value: 'sans-famille', label: t('admin.students.noFamily'), count: sansFamille },
            { value: 'all', label: t('admin.students.all') },
          ]} />
        </div>
        {sansFamille > 0 && statut !== 'sans-famille' && (
          <DataAlert title={t('admin.alerts.studentsNoFamily', { n: sansFamille })} actionLabel={t('admin.alerts.show')} onAction={() => setStatut('sans-famille')}>
            {t('admin.alerts.studentsNoFamilyHint')}
          </DataAlert>
        )}
        <Async {...students} onRetry={() => void students.mutate()} skeleton={<ListSkeleton rows={10} height="h-14" />}
          isEmpty={() => list.length === 0} empty={<EmptyState icon={GraduationCap} title="Aucun élève ne correspond." />}>
          {() => (
            <ul className="divide-y divide-line overflow-hidden rounded-2xl bg-surface ring-1 ring-line">
              {list.map((s) => (
                <li key={s.id}>
                  {/* Élève actif sans classe : rouge pâle jusqu'à son affectation (07/12) */}
                  <button onClick={() => setEdition({ student: s })} className={`flex min-h-16 w-full items-center gap-3 px-4 py-2 text-start hover:bg-surface-2 ${s.statut === 'ACTIF' && s.class_ids.length === 0 ? 'bg-danger-soft/60' : ''}`}>
                    <Avatar prenom={s.prenom} nom={s.nom} />
                    <span className="min-w-0 flex-1">
                      <span className={`block break-words font-semibold ${genreClass(s.genre)}`}>{s.prenom} {s.nom} <span className="text-sm font-normal text-muted">{age(s.date_naissance)}</span></span>
                      {s.family_id
                        ? <span className="block break-words text-sm text-muted">Famille {s.famille}</span>
                        : <span className="block break-words text-sm text-warning">⚠ {t('admin.students.noFamily')}{s.infos_famille && `  — ${s.infos_famille}`}</span>}
                    </span>
                    <span className="hidden flex-wrap justify-end gap-1 sm:flex">
                      {s.statut === 'ARCHIVE' ? <Badge tone="neutral">{t('admin.forms.archived')}</Badge>
                        : s.class_ids.length ? s.class_ids.map((c) => <Badge key={c} tone="primary">{nomClasse(c)}</Badge>)
                        : <Badge tone="warning">{t('admin.students.noClass')}</Badge>}
                    </span>
                    <Pencil aria-hidden size={16} className="shrink-0 text-muted" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Async>
      </div>
      <BottomSheet open={!!edition} onOpenChange={(o) => !o && setEdition(null)}
        title={edition?.student ? `${edition.student.prenom} ${edition.student.nom}` : t('admin.students.new')}>
        {edition && (
          <StudentForm student={edition.student} families={families.data ?? []} classes={classes.data ?? []}
            onSubmit={async (input, ids) => {
              if (me.impersonating) throw new Error(t('common.readOnly'))
              await save(input, ids); haptic.success(); setEdition(null); toast.show(`${input.prenom} enregistré(e).`)
            }} />
        )}
      </BottomSheet>
    </>
  )
}

// -------------------------------------------------------------------- Classes
export function ManageClassesPage() {
  const toast = useToast()
  const { data: p } = useParametres()
  const classes = useAllClasses()
  const students = useStudentsAdmin()
  const profiles = useProfiles()
  const save = useSaveClass()
  const remove = useDeleteClass()
  const [edition, setEdition] = useState<{ classe?: Classe } | null>(null)
  const teachers = (profiles.data ?? []).filter((x) => x.role === 'professeur' && x.actif && !x.compte_ecole)
  const prof = (id: string | null) => profiles.data?.find((x) => x.id === id)
  const effectif = (id: string) => (students.data ?? []).filter((s) => s.statut === 'ACTIF' && s.class_ids.includes(id)).length

  return (
    <>
      <TopBar title={t('admin.classes.title')} subtitle={p?.annee_courante}
        actions={<Button size="sm" className="me-1" onClick={() => setEdition({})}><Plus aria-hidden size={18} /><span className="hidden sm:inline">{t('admin.classes.new')}</span></Button>} />
      <div className="mx-auto max-w-5xl px-4 lg:mx-0 lg:px-8">
        <Async {...classes} onRetry={() => void classes.mutate()} skeleton={<ListSkeleton rows={5} height="h-20" />}
          isEmpty={(d) => d.length === 0} empty={<EmptyState icon={School} title={t('admin.classes.none')} />}>
          {(list) => (
            <div className="grid gap-3 md:grid-cols-2">
              {list.map((c) => {
                const pr = prof(c.teacher_id)
                return (
                  <Card key={c.id} className="flex items-center gap-3">
                    <div className="min-w-0 flex-1">
                      <Link to={`/classes/${c.id}`} className="font-semibold hover:underline">{c.nom_classe}</Link>
                      <div className="text-sm text-muted">
                        {pr ? `${pr.prenom ?? ''} ${pr.nom}` : <span className="text-warning">{t('admin.forms.noTeacher')}</span>}
                        {' · '}{nomJour(c.jour_semaine)}{c.heure_debut && ` ${c.heure_debut.slice(0, 5)}–${c.heure_fin?.slice(0, 5) ?? ''}`}
                      </div>
                    </div>
                    <Badge tone="primary"><Users aria-hidden size={12} />{effectif(c.id)}</Badge>
                    <Button variant="ghost" size="sm" aria-label={`Modifier ${c.nom_classe}`} onClick={() => setEdition({ classe: c })}><Pencil aria-hidden size={16} /></Button>
                  </Card>
                )
              })}
            </div>
          )}
        </Async>
      </div>
      <BottomSheet open={!!edition} onOpenChange={(o) => !o && setEdition(null)} title={edition?.classe?.nom_classe ?? t('admin.classes.new')}>
        {edition && (
          <ClassForm classe={edition.classe} teachers={teachers}
            onSubmit={async (input) => { await save(input); setEdition(null); haptic.success(); toast.show(`${input.nom_classe} enregistrée.`) }}
            onDelete={edition.classe ? async () => { await remove(edition.classe!.id); setEdition(null); toast.show('Classe supprimée.', { tone: 'info' }) } : undefined} />
        )}
      </BottomSheet>
    </>
  )
}

// --------------------------------------------------------------------- Comptes
const TON_ROLE = { admin: 'accent', secretariat: 'info', professeur: 'primary', famille: 'neutral' } as const

export function AccountsPage() {
  const me = useSession()
  const toast = useToast()
  const { data: p } = useParametres()
  const profiles = useProfiles()
  const families = useFamiliesLite()
  const actions = useAccountActions()
  const saveFamily = useSaveFamily()
  const classesAnnee = useAllClasses()
  // Famille déjà enregistrée lors d'un essai précédent (compte en échec) : on la met à jour au lieu d'en créer une 2e
  const familleCreee = useRef<string | null>(null)
  const [q, setQ] = useState('')
  const [role, setRole] = useState<Role | 'all'>('all')
  const [creation, setCreation] = useState(false)
  const [identifiants, setIdentifiants] = useState<{ prenom: string | null; identifiant: string; password: string; telephone: string | null } | null>(null)
  const [choixDirecteur, setChoixDirecteur] = useState(false)
  const setDirection = useSetDirection()
  const nomComplet = (x: ProfileRow) => `${x.prenom ?? ''} ${x.nom}`.trim()
  const directeur = (profiles.data ?? []).find((x) => x.direction === 'DIRECTEUR' && x.actif && !x.compte_ecole)
  const profs = (profiles.data ?? []).filter((x) => x.role === 'professeur' && x.actif && !x.compte_ecole)

  // Seul l'admin nomme le directeur (vérifié aussi par la base : definir_direction)
  async function nommerDirecteur(x: ProfileRow) {
    if (x.id === directeur?.id) return
    if (!window.confirm(t('admin.accounts.confirmDirector', { name: nomComplet(x), ancien: directeur ? nomComplet(directeur) : '—' }))) return
    try { await setDirection(x.id, 'DIRECTEUR'); haptic.success(); setChoixDirecteur(false); toast.show(t('admin.accounts.directorDone', { name: nomComplet(x) }), { tone: 'success' }) }
    catch (e) { haptic.error(); toast.show((e as Error).message, { tone: 'error' }) }
  }

  const list = useMemo(() => (profiles.data ?? []).filter((x) => (role === 'all' || x.role === role)
    && correspond(q, x.prenom, x.nom, emailVersIdentifiant(x.email), x.famille, x.telephone)), [profiles.data, q, role])

  async function basculer(x: ProfileRow) {
    if (x.actif && !window.confirm(t('admin.accounts.confirmDeactivate'))) return
    try { await actions.setActive(x.id, !x.actif); toast.show(x.actif ? 'Compte désactivé.' : 'Compte réactivé.', { tone: 'info' }) }
    catch (e) { toast.show((e as Error).message, { tone: 'error' }) }
  }
  async function changerStatut(x: ProfileRow, statut: StatutProf) {
    try { await actions.setStatutProf(x.id, statut); toast.show(`${x.prenom ?? ''} ${x.nom} : ${STATUTS[statut]}.`, { tone: 'info' }) }
    catch (e) { toast.show((e as Error).message, { tone: 'error' }) }
  }
  // Un seul mot de passe à la fois : un double clic en créait deux, et celui affiché n'était plus le bon
  const enCours = useRef(false)
  const [reinit, setReinit] = useState<string | null>(null)
  async function nouveauMotDePasse(x: ProfileRow) {
    if (enCours.current) return
    if (!window.confirm(t('admin.accounts.confirmReset', { name: `${x.prenom ?? ''} ${x.nom}`.trim() }))) return
    enCours.current = true; setReinit(x.id)
    const password = motDePasseProvisoire()
    try {
      const identifiant = await actions.resetPassword(x.id, password)
      setIdentifiants({ prenom: x.prenom, identifiant: emailVersIdentifiant(identifiant ?? x.email) ?? '', password, telephone: x.telephone })
    } catch (e) { toast.show((e as Error).message, { tone: 'error' }) }
    finally { enCours.current = false; setReinit(null) }
  }

  return (
    <>
      <TopBar title={t('admin.accounts.title')} subtitle={profiles.data && `${profiles.data.filter((x) => x.actif).length} comptes actifs`}
        actions={<>
          {!me.impersonating && (
            <Button size="sm" variant="secondary" className="me-1" aria-label={t('admin.accounts.director')} title={t('admin.accounts.director')} onClick={() => setChoixDirecteur(true)}>
              <ShieldCheck aria-hidden size={18} /><span className="hidden sm:inline">{t('admin.accounts.director')}</span></Button>
          )}
          <Button size="sm" className="me-1" onClick={() => setCreation(true)}><Plus aria-hidden size={18} /><span className="hidden sm:inline">{t('admin.accounts.new')}</span></Button>
        </>} />
      <div className="mx-auto max-w-5xl space-y-4 px-4 lg:mx-0 lg:px-8">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
          <SearchInput value={q} onChange={setQ} placeholder="Nom, identifiant, famille…" />
          <Segmented label={t('admin.forms.role')} value={role} onChange={setRole} options={[
            { value: 'all', label: t('common.all') }, { value: 'professeur', label: t('roles.professeur') },
            { value: 'famille', label: t('roles.famille') }, { value: 'secretariat', label: t('roles.secretariat') }, { value: 'admin', label: t('roles.admin') },
          ]} />
        </div>
        <Async {...profiles} onRetry={() => void profiles.mutate()} skeleton={<ListSkeleton rows={8} />}>
          {() => (
            <ul className="divide-y divide-line overflow-hidden rounded-2xl bg-surface ring-1 ring-line">
              {list.map((x) => (
                <li key={x.id} className={`flex min-h-16 items-center gap-3 px-4 py-2 ${x.actif ? '' : 'opacity-55'}`}>
                  <Avatar prenom={x.prenom} nom={x.nom} />
                  <div className="min-w-0 flex-1">
                    <div className="break-words font-medium">{x.prenom} {x.nom} {!x.actif && <Badge tone="danger" className="ms-1">{t('admin.accounts.inactive')}</Badge>}
                      {x.direction === 'DIRECTEUR' && <Badge tone="success" className="ms-1">{x.compte_ecole ? 'Compte de l’école · droits du directeur' : t('admin.accounts.directorBadge')}</Badge>}
                      {x.direction === 'ADJOINT' && <Badge tone="success" className="ms-1">Mêmes droits que le directeur</Badge>}</div>
                    <div className="break-words font-mono text-xs text-muted"><span className="break-all">{emailVersIdentifiant(x.email) ?? '—'}</span>{x.famille && <span className="font-sans"> · famille {x.famille}</span>}</div>
                    {/* Sur téléphone, le rôle passe sous le nom pour lui laisser toute la largeur */}
                    <Badge tone={TON_ROLE[x.role]} className="mt-1 sm:!hidden">{x.compte_ecole ? 'Direction' : x.role === 'professeur' ? STATUTS[x.statut_prof ?? 'PROFESSEUR'] : t(`roles.${x.role}`)}</Badge>
                  </div>
                  <Badge tone={TON_ROLE[x.role]} className="!hidden sm:!inline-flex">{x.compte_ecole ? 'Direction' : x.role === 'professeur' ? STATUTS[x.statut_prof ?? 'PROFESSEUR'] : t(`roles.${x.role}`)}</Badge>
                  {x.id !== me.real_id && !me.impersonating && (
                    <>
                      {x.role === 'professeur' && !x.compte_ecole && me.real_role === 'admin' && (
                        <label className="flex items-center gap-1 text-xs text-muted" title="Statut (mêmes droits pour les trois)">
                          <GraduationCap aria-hidden size={16} />
                          <select aria-label="Statut" value={x.statut_prof ?? 'PROFESSEUR'} onChange={(e) => void changerStatut(x, e.target.value as StatutProf)}
                            className="rounded-lg bg-surface-2 px-1 py-1 text-xs ring-1 ring-line">
                            {(Object.keys(STATUTS) as StatutProf[]).map((s) => <option key={s} value={s}>{STATUTS[s]}</option>)}
                          </select>
                        </label>
                      )}
                      <Button variant="ghost" size="sm" aria-label={t('admin.accounts.resetPassword')} title={t('admin.accounts.resetPassword')} disabled={reinit !== null} onClick={() => void nouveauMotDePasse(x)}><KeyRound aria-hidden size={16} className={reinit === x.id ? 'animate-pulse' : ''} /></Button>
                      <Button variant="ghost" size="sm" aria-label={x.actif ? t('admin.accounts.deactivate') : t('admin.accounts.reactivate')}
                        title={x.actif ? t('admin.accounts.deactivate') : t('admin.accounts.reactivate')} onClick={() => void basculer(x)}>
                        <Power aria-hidden size={16} className={x.actif ? 'text-danger' : 'text-success'} />
                      </Button>
                    </>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Async>
      </div>

      <BottomSheet open={creation} onOpenChange={(o) => { setCreation(o); if (!o) familleCreee.current = null }} title={t('admin.accounts.new')}>
        {creation && (
          <AccountForm families={families.data ?? []}
            classes={classesAnnee.data ?? []}
            onCreateFamily={async (input: FamilyInput, enfants) => {
              // 1. Fiche famille (code attribué automatiquement s'il n'est pas saisi)
              const code = input.code_famille?.trim() || prochainCodeFamille(families.data ?? [])
              const f = await saveFamily({ ...input, id: familleCreee.current ?? undefined, code_famille: code.toUpperCase() }, familleCreee.current ? [] : enfants)
              familleCreee.current = f.id
              // 2. Compte : identifiant = e-mail de la famille, sinon son code ; mot de passe provisoire généré
              const identifiant = f.email_principal || f.code_famille || code
              const password = motDePasseProvisoire()
              const telephone = f.resp1_tel ?? f.resp2_tel ?? null
              const [r] = await actions.create([{ identifiant, password, role: 'famille', nom: f.nom_famille, prenom: f.resp1_prenom || null, telephone, family_id: f.id }])
              if (!r?.ok) throw new Error(`Fiche famille enregistrée (${f.code_famille}), mais compte non créé : ${r?.error ?? 'erreur inconnue'}`)
              familleCreee.current = null
              haptic.success(); setCreation(false)
              setIdentifiants({ prenom: f.resp1_prenom, identifiant, password, telephone })
            }}
            onSubmit={async (input) => {
              const [r] = await actions.create([input])
              if (!r?.ok) throw new Error(r?.error ?? 'Création impossible')
              haptic.success(); setCreation(false)
              setIdentifiants({ prenom: input.prenom, identifiant: input.identifiant, password: input.password, telephone: input.telephone })
            }} />
        )}
      </BottomSheet>
      <BottomSheet open={choixDirecteur} onOpenChange={setChoixDirecteur} title={t('admin.accounts.director')}>
        <div className="space-y-3">
          <p className="rounded-2xl bg-surface-2 p-3 text-sm">{t('admin.accounts.directorIntro')}</p>
          {profs.length === 0 ? <p className="text-sm text-muted">{t('admin.accounts.directorNone')}</p> : (
            <ul className="divide-y divide-line overflow-hidden rounded-2xl bg-surface ring-1 ring-line">
              {profs.map((x) => (
                <li key={x.id}>
                  <button type="button" disabled={x.id === directeur?.id} onClick={() => void nommerDirecteur(x)}
                    className="pressable flex min-h-14 w-full items-center gap-3 px-4 py-2 text-start disabled:cursor-default">
                    <Avatar prenom={x.prenom} nom={x.nom} />
                    <span className="min-w-0 flex-1 break-words font-medium">{nomComplet(x)}</span>
                    {x.id === directeur?.id && <Badge tone="success"><ShieldCheck aria-hidden size={14} className="me-1" />{t('admin.accounts.directorCurrent')}</Badge>}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </BottomSheet>
      <BottomSheet open={!!identifiants} onOpenChange={(o) => !o && setIdentifiants(null)} title={t('admin.accounts.created')}>
        {identifiants && <CredentialCard {...identifiants} etablissement={p?.nom_etablissement ?? ''} />}
      </BottomSheet>
    </>
  )
}

// ------------------------------------------------------------- Cotisations
export function SettingsPage() {
  const toast = useToast()
  const { data: p } = useParametres()
  const bareme = useBareme()
  const saveBareme = useSaveBareme()
  const [lignes, setLignes] = useState<string[] | null>(null)
  const valeurs = lignes ?? (bareme.data ?? []).map((b) => (b.montant_cents / 100).toString().replace('.', ','))
  const invalides = valeurs.some((v) => !(parseAmountToCents(v) >= 0))

  async function enregistrer() {
    try {
      await saveBareme(valeurs.map((v, i) => ({ nb_enfants: i + 1, montant_cents: parseAmountToCents(v) })))
      setLignes(null); haptic.success(); toast.show(t('admin.settings.saved'))
    } catch (e) { toast.show((e as Error).message, { tone: 'error' }) }
  }

  return (
    <>
      <TopBar title={t('admin.settings.title')} subtitle={p?.annee_courante} />
      <div className="mx-auto max-w-lg space-y-4 px-4 lg:mx-0 lg:px-8">
        <p className="text-sm text-muted">{t('admin.settings.intro')}</p>
        <Card>
          <Async {...bareme} onRetry={() => void bareme.mutate()} skeleton={<ListSkeleton rows={4} height="h-12" />}>
            {() => (
              <div className="space-y-3">
                {valeurs.map((v, i) => (
                  <label key={i} className="flex items-center gap-3">
                    <span className="w-36 shrink-0 text-sm font-medium whitespace-nowrap">{i === valeurs.length - 1 && valeurs.length > 1 ? t('admin.settings.andMore', { n: i + 1 }) : t('admin.settings.children', { n: i + 1 })}</span>
                    <input value={v} inputMode="decimal" onChange={(e) => setLignes(valeurs.map((x, j) => (j === i ? e.target.value : x)))}
                      aria-invalid={!(parseAmountToCents(v) >= 0)} className={`${inputClass} text-end tabular-nums`} />
                    <span className="text-muted">€</span>
                    {i === valeurs.length - 1 && valeurs.length > 1 && (
                      <Button variant="ghost" size="sm" aria-label="Supprimer ce palier" onClick={() => setLignes(valeurs.slice(0, -1))}><Trash2 aria-hidden size={16} /></Button>
                    )}
                  </label>
                ))}
                <Button variant="secondary" block onClick={() => setLignes([...valeurs, valeurs.at(-1) ?? '0'])}><Plus aria-hidden size={16} />{t('admin.settings.addTier')}</Button>
              </div>
            )}
          </Async>
        </Card>
        {valeurs.length > 0 && !invalides && (
          <p className="text-sm text-muted">Ex. : {valeurs.map((v, i) => `${i + 1}${i === valeurs.length - 1 ? '+' : ''} → ${formatCents(parseAmountToCents(v))}`).join(' · ')}</p>
        )}
        <Button size="lg" block disabled={!lignes || invalides} onClick={() => void enregistrer()}>{t('common.save')}</Button>
      </div>
    </>
  )
}

