import { CalendarDays, CheckCheck, ChevronLeft, ChevronRight, FileText, Info, LogOut, NotebookPen, PencilLine, Sheet, TriangleAlert, UserCheck, UserPlus, Users } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useSWRConfig } from 'swr'
import { ClassEditSheet } from '../../components/teacher/ClassEditSheet'
import { ClassAliasSheet } from '../../components/teacher/ClassAliasSheet'
import { Segmented } from '../../components/ui/Segmented'
import { useTeachersTeam } from '../../lib/hooks/schoolLife'
import { api } from '../../lib/api'
import { AddStudentSheet } from '../../components/teacher/AddStudentSheet'
import { messageInscription } from '../../lib/inscription'
import { useEffect, useMemo, useState } from 'react'
import { useParams } from 'react-router-dom'
import { TopBar } from '../../components/shell/TopBar'
import { EcartSheet, type Choix } from '../../components/teacher/EcartSheet'
import { LateSheet } from '../../components/teacher/LateSheet'
import { MissingPhoneSheet, sansNumero } from '../../components/teacher/MissingPhone'
import { StudentRow } from '../../components/teacher/StudentRow'
import { StudentEditSheet } from '../../components/teacher/StudentEditSheet'
import { StudentSheet } from '../../components/teacher/StudentSheet'
import { ClassChangeRequestForm } from '../../components/teacher/ClassChangeRequestForm'
import { codeOf, estPresent, type Code, type Mark } from '../../components/teacher/types'
import { ActionBar } from '../../components/ui/ActionBar'
import { BottomSheet } from '../../components/ui/BottomSheet'
import { Button } from '../../components/ui/Button'
import { Async, EmptyState, ListSkeleton } from '../../components/ui/States'
import { useToast } from '../../components/ui/Toast'
import { aujourdhui, creneauParDefaut, estJourDeCours, jourPrecedent, jourSuivant, libelleCreneau } from '../../lib/creneaux'
import { formatDateLong, formatTime } from '../../lib/format'
import { genreClass } from '../../lib/genre'
import { t } from '../../lib/i18n'
import { haptic } from '../../lib/native/haptics'
import { useParametres, useSession } from '../../lib/hooks/session'
import {
  useAllClasses, useClass, useClassAttendance, useClassRoster, useCreateChangeRequest, useEnrollStudent, useNomClasse, useRollCallPassages,
  useSubmitRollCall, useVacances,
} from '../../lib/hooks/teacher'
import type { AttendanceRecord, Creneau, RosterEntry, RollCallInput } from '../../lib/types'

const same = (a?: Mark, b?: Mark) =>
  a?.statut === b?.statut && (a?.remarque ?? '') === (b?.remarque ?? '') && (a?.minutes_retard ?? null) === (b?.minutes_retard ?? null)

/**
 * Page d'une classe = l'appel, par demi-journée (samedi / mercredi, et jours de cours des vacances ; le jour même
 * est toujours possible). Boutons : saisir des notes, nom de la classe. Plusieurs professeurs se succèdent :
 * le premier fait l'appel, les suivants le trouvent prérempli. Toute différence de présence avec l'appel
 * d'un collègue doit être expliquée (retard, erreur, parti avec un parent) ; sinon la direction est prévenue.
 */
export default function RollCallPage() {
  const { classId = '' } = useParams()
  const me = useSession()
  const toast = useToast()
  const classe = useClass(classId)
  const vacances = useVacances().data ?? []
  const nomClasse = useNomClasse()
  const [date, setDate] = useState(aujourdhui)
  const [creneauChoisi, setCreneauChoisi] = useState<Creneau | null>(null)
  const creneau = creneauChoisi ?? creneauParDefaut(date, classe.data?.groupe, vacances)
  const roster = useClassRoster(classId)
  const attendance = useClassAttendance(classId, date, creneau)
  const passages = useRollCallPassages(classId, date, creneau)
  const classes = useAllClasses()
  const submit = useSubmitRollCall(classId, date, creneau)
  const createRequest = useCreateChangeRequest()
  const { data: p } = useParametres()

  const [marks, setMarks] = useState<Record<string, Mark>>({})
  const [retard, setRetard] = useState<RosterEntry | null>(null)
  const [fiche, setFiche] = useState<RosterEntry | null>(null)
  const [demande, setDemande] = useState<RosterEntry | null>(null)
  const [edition, setEdition] = useState<RosterEntry | null>(null)
  const [numero, setNumero] = useState<RosterEntry | null>(null)
  const [ecartOuvert, setEcartOuvert] = useState<RosterEntry | null>(null)
  const [alerte, setAlerte] = useState(false)
  const [ajout, setAjout] = useState(false)
  const enroll = useEnrollStudent(classId)
  const [envoi, setEnvoi] = useState(false)

  const direction = (me.role === 'professeur' && !!me.direction) || me.role === 'admin'
  const equipe = useTeachersTeam(direction)
  const { mutate } = useSWRConfig()
  const [nommer, setNommer] = useState(false)
  const [modifier, setModifier] = useState(false)
  const precedent = jourPrecedent(date, vacances)
  const suivant = jourSuivant(date, vacances)
  const allerA = (d: string | null) => { if (!d) return; haptic.select(); setDate(d); setCreneauChoisi(null) }

  // Appel enregistré = point de départ (prérempli pour le professeur suivant)
  const enregistres = useMemo(() => new Map((attendance.data ?? []).map((a) => [a.student_id, a])), [attendance.data])
  const initiales = useMemo(() => Object.fromEntries([...enregistres].map(([id, a]) =>
    [id, { statut: a.statut, remarque: a.remarque ?? '', minutes_retard: a.minutes_retard }])) as Record<string, Mark>,
  [enregistres])
  useEffect(() => { setMarks(initiales) }, [initiales])

  const eleves = roster.data ?? []
  const parCollegue = (a?: AttendanceRecord) => !!a && !a.parti_a && !!a.saisi_par && a.saisi_par !== me.real_id
  const nomCollegue = (a?: AttendanceRecord) => passages.data?.filter((x) => x.prof_id === a?.saisi_par).at(-1)?.prof ?? 'un collègue'
  /** Écart = la présence/absence change par rapport à l'appel d'un collègue. */
  const enEcart = (id: string) => {
    const a = enregistres.get(id)
    return parCollegue(a) && !!marks[id] && estPresent(a!.statut) !== estPresent(marks[id]!.statut)
  }
  const modifies = eleves.filter((e) => marks[e.id] && !same(marks[e.id], initiales[e.id])).map((e) => e.id)
  const nonExpliques = modifies.filter((id) => enEcart(id) && (!marks[id]!.motif || marks[id]!.motif === 'INCONNU'))
  const compte = { P: 0, A: 0, R: 0, vide: 0 }
  for (const e of eleves) { const c = codeOf(marks[e.id]?.statut); if (c) compte[c]++; else compte.vide++ }

  const autresPassages = (passages.data ?? []).filter((x) => x.prof_id !== me.real_id)
  // Un seul appel par demi-journée (1re heure) : les professeurs suivants signalent seulement une arrivée ou un départ
  const premier = passages.data?.[0]?.prof_id ?? [...enregistres.values()].find((a) => a.saisi_par)?.saisi_par ?? null
  const suivi = !!passages.data && !!premier && premier !== me.real_id && !direction && me.role === 'professeur'
  const [retardSuivi, setRetardSuivi] = useState<RosterEntry | null>(null)
  async function signaler(rec: RollCallInput, message: string) {
    setEnvoi(true)
    try {
      const r = await submit([rec])
      haptic.success()
      toast.show(r.etat === 'queued' ? t('teacher.savedOffline') : message, { tone: r.etat === 'queued' ? 'info' : 'success' })
    } catch (err) { haptic.error(); toast.show((err as Error).message, { tone: 'error' }) } finally { setEnvoi(false) }
  }
  const dejaPasse = (passages.data ?? []).some((x) => x.prof_id === me.real_id)
  const peutConfirmer = modifies.length === 0 && autresPassages.length > 0 && !dejaPasse

  const set = (id: string, patch: Partial<Mark>) =>
    setMarks((m) => ({ ...m, [id]: { statut: 'PRESENT', remarque: '', minutes_retard: null, ...m[id], ...patch } }))

  /** Après un changement : si la présence diffère de l'appel du collègue, on demande l'explication. */
  function apres(e: RosterEntry, statut: Mark['statut']) {
    const a = enregistres.get(e.id)
    if (parCollegue(a) && estPresent(a!.statut) !== estPresent(statut)) setEcartOuvert(e)
    else set(e.id, { motif: null })
  }

  function marquer(e: RosterEntry, code: Code) {
    haptic.select()
    if (code === 'P') { set(e.id, { statut: 'PRESENT', minutes_retard: null }); apres(e, 'PRESENT') }
    if (code === 'A') {
      const statut = marks[e.id]?.statut === 'ABSENT_JUSTIFIE' ? 'ABSENT_JUSTIFIE' : 'ABSENT_NON_JUSTIFIE'
      set(e.id, { statut, minutes_retard: null }); apres(e, statut)
    }
    if (code === 'R') setRetard(e)
  }

  function tousPresents() {
    haptic.success()
    setMarks((m) => {
      const n = { ...m }
      for (const e of eleves) if (!n[e.id]) n[e.id] = { statut: 'PRESENT', remarque: '', minutes_retard: null }
      return n
    })
  }

  async function valider(forcer = false) {
    if (nonExpliques.length && !forcer) { setAlerte(true); return }
    setAlerte(false)
    setEnvoi(true)
    const records: RollCallInput[] = modifies.map((id) => {
      const m = marks[id]!
      return { student_id: id, statut: m.statut, remarque: m.remarque.trim() || null, minutes_retard: m.minutes_retard,
        motif: enEcart(id) && m.motif && m.motif !== 'INCONNU' ? m.motif : null }
    })
    try {
      const r = await submit(records)
      if (r.etat === 'queued') toast.show(t('teacher.savedOffline'), { tone: 'info' })
      else if (r.resultat.non_expliques) { haptic.error(); toast.show(t('rollcall.alertSent', { n: r.resultat.non_expliques }), { tone: 'error' }) }
      else {
        haptic.success()
        toast.show(records.length === 0 ? t('rollcall.confirmed') : r.resultat.ecarts ? t('rollcall.savedEcarts', { n: r.resultat.ecarts }) : t('teacher.saved'),
          { tone: 'success' })
      }
    } catch (e) {
      haptic.error()
      toast.show((e as Error).message, { tone: 'error' })
    } finally {
      setEnvoi(false)
    }
  }

  const libelleEcart = (id: string) => {
    if (!enEcart(id)) return null
    const m = marks[id]!.motif
    if (!m || m === 'INCONNU') return { explique: false, label: t('rollcall.ecart.unexplained') }
    const cle = m === 'ERREUR' ? (estPresent(marks[id]!.statut) ? 'ERREUR_toPresent' : 'ERREUR_toAbsent') : m
    return { explique: true, label: t('rollcall.ecart.explained', { motif: t(`rollcall.ecart.${cle}` as 'rollcall.ecart.RETARD') }) }
  }
  const ecartA = ecartOuvert ? enregistres.get(ecartOuvert.id) : undefined

  return (
    <>
      <TopBar title={classe.data ? nomClasse(classe.data) : t('nav.rollCall')} back="/classes"
        subtitle={classe.data && nomClasse(classe.data) !== classe.data.nom_classe ? classe.data.nom_classe : undefined} />

      <div className="mx-auto lg:mx-0 max-w-2xl space-y-3 px-3 lg:px-8">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Link to={`/classes/${classId}/feuille-appel`}
            className="pressable flex min-h-11 items-center justify-center gap-2 rounded-xl bg-surface px-3 text-sm font-semibold ring-1 ring-line">
            <Sheet aria-hidden size={18} className="text-primary" />Feuille d’appel
          </Link>
          <Link to={`/classes/${classId}/grades`}
            className="pressable flex min-h-11 items-center justify-center gap-2 rounded-xl bg-surface px-3 text-sm font-semibold ring-1 ring-line">
            <NotebookPen aria-hidden size={18} className="text-primary" />Saisir des notes
          </Link>
          <Link to={`/classes/${classId}/bulletins`}
            className="pressable flex min-h-11 items-center justify-center gap-2 rounded-xl bg-surface px-3 text-sm font-semibold ring-1 ring-line">
            <FileText aria-hidden size={18} className="text-primary" />Bulletins
          </Link>
          <button type="button" onClick={() => setNommer(true)}
            className="pressable flex min-h-11 items-center justify-center gap-2 rounded-xl bg-surface px-3 text-sm font-semibold ring-1 ring-line">
            <PencilLine aria-hidden size={18} className="text-primary" />Nom de la classe
          </button>
        </div>
        {direction && (
          <button type="button" onClick={() => setModifier(true)} disabled={me.impersonating}
            className="pressable flex min-h-10 w-full items-center justify-center gap-2 rounded-xl text-sm font-medium text-primary disabled:opacity-50">
            <PencilLine aria-hidden size={16} />Direction : nom officiel, professeur principal, grands / petits
          </button>
        )}

        {/* Demi-journée et jour de cours */}
        <Segmented label="Demi-journée" value={creneau} className="w-full"
          onChange={(c) => { haptic.select(); setCreneauChoisi(c) }}
          options={[{ value: 'MATIN', label: libelleCreneau('MATIN') }, { value: 'APRES_MIDI', label: libelleCreneau('APRES_MIDI') }]} />
        <div className="flex items-center justify-between gap-2 text-sm">
          <button type="button" disabled={!precedent} onClick={() => allerA(precedent)} aria-label="Séance précédente"
            className="pressable inline-flex min-h-10 items-center gap-1 rounded-lg px-2 text-muted disabled:opacity-30">
            <ChevronLeft aria-hidden size={18} className="rtl:rotate-180" />Précédente
          </button>
          <span className="flex items-center gap-1 text-center font-semibold first-letter:uppercase">
            <CalendarDays aria-hidden size={16} className="shrink-0 text-primary" />{formatDateLong(date)}
          </span>
          <button type="button" disabled={!suivant} onClick={() => allerA(suivant)} aria-label="Séance suivante"
            className="pressable inline-flex min-h-10 items-center gap-1 rounded-lg px-2 text-muted disabled:opacity-30">
            Suivante<ChevronRight aria-hidden size={18} className="rtl:rotate-180" />
          </button>
        </div>
        {!estJourDeCours(date, vacances) && (
          <p className="rounded-xl bg-surface-2 p-2 text-center text-xs text-muted">Jour sans cours prévu au calendrier : l’appel reste possible pour aujourd’hui.</p>
        )}

        {passages.data && (
          <p className={`flex gap-2 rounded-xl p-3 text-sm ${autresPassages.length || enregistres.size ? 'bg-info-soft' : 'bg-surface-2'}`}>
            <Info aria-hidden size={18} className="mt-0.5 shrink-0 text-info" />
            {passages.data.length === 0 && enregistres.size === 0 ? t('rollcall.first') : passages.data.length === 0 ? t('rollcall.already', { profs: 'un collègue' })
              : t('rollcall.already', { profs: `${passages.data[0]!.prof} (${formatTime(passages.data[0]!.fait_le)})` })}
            {suivi && <> {t('rollcall.followUp')}</>}
          </p>
        )}

        <div className="flex items-center justify-between gap-2 px-1">
          <p className="text-xs text-muted lg:hidden">{t('teacher.swipeHint')}</p>
          {compte.vide > 0 && !suivi && (
            <Button variant="accent" onClick={tousPresents} className="ms-auto">
              <CheckCheck aria-hidden size={18} />{t('teacher.allPresent')}
            </Button>
          )}
        </div>

        <Async data={roster.data} error={roster.error ?? attendance.error} isLoading={roster.isLoading || attendance.isLoading}
          onRetry={() => { void roster.mutate(); void attendance.mutate() }} skeleton={<ListSkeleton rows={8} height="h-[4.5rem]" />}
          isEmpty={(d) => d.length === 0} empty={<EmptyState icon={Users} title={t('teacher.noPupil')} />}>
          {(list) => suivi ? (
            <ul className="space-y-2">
              {list.map((e) => {
                const a = enregistres.get(e.id)
                return (
                  <SuiviRow key={e.id} eleve={e} statut={a?.statut ?? null} parti={a?.parti_a ?? null} disabled={envoi || me.impersonating}
                    onOpen={() => setFiche(e)}
                    onArrive={() => setRetardSuivi(e)}
                    onParti={() => {
                      if (a && window.confirm(t('rollcall.leftConfirm', { eleve: e.prenom }))) {
                        void signaler({ student_id: e.id, statut: a.statut, remarque: null, minutes_retard: null, motif: 'PARTI_AVEC_PARENT' }, t('rollcall.leftSaved', { eleve: e.prenom }))
                      }
                    }}
                    onMark={(statut) => void signaler({ student_id: e.id, statut, remarque: null, minutes_retard: null, motif: null }, t('teacher.saved'))} />
                )
              })}
            </ul>
          ) : (
            <ul className="space-y-2">
              {list.map((e) => {
                const a = enregistres.get(e.id)
                return (
                  <StudentRow key={e.id} student={e} mark={marks[e.id]} onMark={(c) => marquer(e, c)} onOpen={() => setFiche(e)}
                    onToggleExcused={() => set(e.id, { statut: marks[e.id]?.statut === 'ABSENT_JUSTIFIE' ? 'ABSENT_NON_JUSTIFIE' : 'ABSENT_JUSTIFIE' })}
                    onMissingPhone={sansNumero(e) ? () => setNumero(e) : undefined}
                    parti={a?.parti_a ? t('rollcall.leftAt', { heure: formatTime(a.parti_a) }) : null}
                    ecart={libelleEcart(e.id)} onEcart={() => setEcartOuvert(e)} />
                )
              })}
            </ul>
          )}
        </Async>
        <Button variant="secondary" block onClick={() => setAjout(true)}>
          <UserPlus aria-hidden size={18} />{t('enroll.button')}
        </Button>
      </div>

      <ClassAliasSheet classe={classe.data} alias={classe.data ? nomClasse(classe.data) : ''} open={nommer} onOpenChange={setNommer}
        classes={classes.data ?? []} onRequest={async (input) => { await createRequest(input); toast.show(t('className.sent')) }} />
      <ClassEditSheet classe={classe.data} teachers={equipe.data ?? []} open={modifier} onOpenChange={setModifier}
        onSubmit={async (nom, teacherId, groupe) => {
          await api.updateClass(classId, nom, teacherId, groupe)
          await mutate((k) => Array.isArray(k) && ['class', 'classes', 'teacher-classes', 'prof-principal'].includes(k[0] as string))
          toast.show('Classe mise à jour.')
        }} />

      {!suivi && <ActionBar>
        <div className="contents">
          <div className="flex gap-3 ps-2 text-sm font-semibold tabular-nums" aria-live="polite">
            <span className="text-success">P {compte.P}</span>
            <span className="text-danger">A {compte.A}</span>
            <span className="text-warning">R {compte.R}</span>
            {compte.vide > 0 && <span className="text-muted">· {compte.vide}</span>}
          </div>
          <Button size="lg" className="flex-1" onClick={() => void valider()}
            disabled={(modifies.length === 0 && !peutConfirmer) || envoi || me.impersonating}>
            {me.impersonating ? t('common.readOnly')
              : modifies.length ? t('teacher.validate', { n: modifies.length })
              : peutConfirmer ? t('rollcall.confirm') : t('teacher.upToDate')}
          </Button>
        </div>
      </ActionBar>}

      <LateSheet open={!!retardSuivi} onOpenChange={(o) => !o && setRetardSuivi(null)} studentName={retardSuivi?.prenom ?? ''}
        onConfirm={(m) => {
          if (retardSuivi) void signaler({ student_id: retardSuivi.id, statut: 'RETARD', remarque: null, minutes_retard: m, motif: 'RETARD' }, t('rollcall.arrivedSaved', { eleve: retardSuivi.prenom }))
        }} />

      <LateSheet open={!!retard} onOpenChange={(o) => !o && setRetard(null)} studentName={retard?.prenom ?? ''}
        onConfirm={(m) => { if (retard) { set(retard.id, { statut: 'RETARD', minutes_retard: m }); apres(retard, 'RETARD') } }} />

      <EcartSheet open={!!ecartOuvert} onOpenChange={(o) => !o && setEcartOuvert(null)}
        eleve={ecartOuvert?.prenom ?? ''} profAvant={nomCollegue(ecartA)}
        versPresent={!!ecartOuvert && estPresent(marks[ecartOuvert.id]?.statut)}
        valeur={(ecartOuvert && marks[ecartOuvert.id]?.motif) || null}
        onValider={(choix: Choix, commentaire) => {
          if (!ecartOuvert) return
          set(ecartOuvert.id, { motif: choix, remarque: commentaire || marks[ecartOuvert.id]?.remarque || '',
            ...(choix === 'RETARD' ? { statut: 'RETARD' as const } : {}) })
          if (choix === 'INCONNU') haptic.error()
        }} />

      <BottomSheet open={alerte} onOpenChange={setAlerte} title={t('rollcall.unexplainedTitle', { n: nonExpliques.length })}>
        <div className="space-y-4">
          <p className="flex gap-2 rounded-2xl bg-danger-soft p-3 text-sm">
            <TriangleAlert aria-hidden size={20} className="mt-0.5 shrink-0 text-danger" />{t('rollcall.unexplainedBody')}
          </p>
          <ul className="list-disc ps-6 text-sm font-medium">
            {nonExpliques.map((id) => { const e = eleves.find((x) => x.id === id); return <li key={id}>{e?.prenom} {e?.nom}</li> })}
          </ul>
          <Button size="lg" block variant="secondary" onClick={() => setAlerte(false)}>{t('rollcall.explainFirst')}</Button>
          <Button size="lg" block variant="danger" disabled={envoi} onClick={() => void valider(true)}>{t('rollcall.sendAnyway')}</Button>
        </div>
      </BottomSheet>

      {classe.data && p && (
        <AddStudentSheet open={ajout} onOpenChange={setAjout} classe={classe.data} annee={p.annee_courante} search={api.searchStudents}
          onEnroll={async (id, eleve) => { const r = await enroll(id, eleve); toast.show(messageInscription(r)); return r }} />
      )}

      <StudentEditSheet student={edition} open={!!edition} onOpenChange={(o) => !o && setEdition(null)}
        onSubmit={async (input) => { await createRequest(input); toast.show(t('editFiche.sent')) }} />

      <MissingPhoneSheet student={numero} open={!!numero} onOpenChange={(o) => !o && setNumero(null)}
        onSubmit={async (input) => { await createRequest(input); toast.show(t('missingPhone.sent')) }} />

      <StudentSheet student={fiche} open={!!fiche} onOpenChange={(o) => !o && setFiche(null)} classId={classId}
        remarque={fiche ? marks[fiche.id]?.remarque : ''} onRemarque={fiche && marks[fiche.id] ? (v) => set(fiche.id, { remarque: v }) : undefined}
        onRequest={() => { setDemande(fiche); setFiche(null) }}
        onEdit={() => { setEdition(fiche); setFiche(null) }}
        onMissingPhone={() => { setNumero(fiche); setFiche(null) }}
        messageAbsence={fiche && codeOf(marks[fiche.id]?.statut) === 'A' ? (parent) => t('teacher.absenceMessage', {
          parent: parent ?? '', eleve: fiche.prenom, classe: nomClasse(classe.data) || classe.data?.nom_classe || '', etablissement: p?.nom_etablissement ?? '' }) : undefined} />

      <BottomSheet open={!!demande} onOpenChange={(o) => !o && setDemande(null)}
        title={demande ? `${demande.prenom} ${demande.nom}` : ''} description={classe.data?.nom_classe}>
        {demande && classe.data && (
          <ClassChangeRequestForm classe={classe.data} student={demande} autresClasses={classes.data ?? []}
            onSubmit={async (input) => { await createRequest(input); setDemande(null); toast.show(t('requests.sent')) }} />
        )}
      </BottomSheet>
    </>
  )
}

/** Professeur suivant : l'appel est fait ; il signale seulement une arrivée (noté absent) ou un départ (noté présent). */
function SuiviRow({ eleve, statut, parti, disabled, onOpen, onArrive, onParti, onMark }: {
  eleve: RosterEntry; statut: AttendanceRecord['statut'] | null; parti: string | null; disabled: boolean
  onOpen: () => void; onArrive: () => void; onParti: () => void; onMark: (s: 'PRESENT' | 'ABSENT_NON_JUSTIFIE') => void
}) {
  const absent = statut === 'ABSENT_NON_JUSTIFIE' || statut === 'ABSENT_JUSTIFIE'
  const etat = parti ? { l: t('rollcall.leftAt', { heure: formatTime(parti) }), c: 'bg-surface-2 text-muted' }
    : !statut ? { l: 'Non noté', c: 'bg-surface-2 text-muted' }
    : absent ? { l: 'Absent', c: 'bg-danger-soft text-danger' }
    : statut === 'RETARD' ? { l: 'En retard', c: 'bg-warning-soft text-warning' } : { l: 'Présent', c: 'bg-success-soft text-success' }
  return (
    <li className="flex items-center gap-2 rounded-2xl bg-surface p-2.5 ring-1 ring-line">
      <button type="button" onClick={onOpen} className={`pressable min-w-0 flex-1 text-start font-semibold ${genreClass(eleve.genre)}`}>
        <span className="block break-words">{eleve.prenom} {eleve.nom}</span>
        <span className={`mt-0.5 inline-block rounded-md px-1.5 text-xs font-medium ${etat.c}`}>{etat.l}</span>
      </button>
      {!parti && absent && <Button size="sm" variant="secondary" disabled={disabled} onClick={onArrive}><UserCheck aria-hidden size={16} />Arrivé</Button>}
      {!parti && statut && !absent && <Button size="sm" variant="secondary" disabled={disabled} onClick={onParti}><LogOut aria-hidden size={16} />Parti plus tôt</Button>}
      {!statut && (
        <>
          <Button size="sm" variant="secondary" disabled={disabled} onClick={() => onMark('PRESENT')}>P</Button>
          <Button size="sm" variant="secondary" disabled={disabled} onClick={() => onMark('ABSENT_NON_JUSTIFIE')}>A</Button>
        </>
      )}
    </li>
  )
}
