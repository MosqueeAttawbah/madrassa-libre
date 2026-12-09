import { CalendarClock, ChevronLeft, ChevronRight, MessageCircle, Pencil, Plus, TriangleAlert, UserX } from 'lucide-react'
import { useMemo, useState } from 'react'
import { TopBar } from '../../components/shell/TopBar'
import { ActionBar } from '../../components/ui/ActionBar'
import { BottomSheet } from '../../components/ui/BottomSheet'
import { Button } from '../../components/ui/Button'
import { SelectField, TextField } from '../../components/ui/Field'
import { Segmented } from '../../components/ui/Segmented'
import { Async, EmptyState, ListSkeleton } from '../../components/ui/States'
import { useToast } from '../../components/ui/Toast'
import { aujourdhui, estJourDeCours, jourPrecedent, libelleCreneau } from '../../lib/creneaux'
import { formatDateLong } from '../../lib/format'
import {
  useAbsencesProfs, useActionsEffectifs, useContactsProfs, useEmploiDuTemps, useGereEffectifs, usePlanning,
} from '../../lib/hooks/effectifs'
import { useSession } from '../../lib/hooks/session'
import { useAllClasses, useVacances } from '../../lib/hooks/teacher'
import type { AbsenceProf, ContactProf, Creneau, EdtLigne, PeriodeVacances, RolePermanence, StatutProf } from '../../lib/types'

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const plusJours = (date: string, n: number) => { const d = new Date(`${date}T12:00:00`); d.setDate(d.getDate() + n); return iso(d) }
const ROLES: Record<RolePermanence, string> = { ACCUEIL: 'Accueil', DOUA: 'Do’as' }
const CRENEAUX: Creneau[] = ['MATIN', 'APRES_MIDI']
const JOURS: { jour: 3 | 6; nom: string }[] = [{ jour: 6, nom: 'Samedi' }, { jour: 3, nom: 'Mercredi' }]
const STATUTS: Record<StatutProf, string> = { PROFESSEUR: 'Professeur', USTADHA: 'Ustadha', STAGIAIRE: 'Stagiaire' }
const nomProf = (c?: { prenom: string | null; nom: string } | null) => (c ? `${c.prenom ?? ''} ${c.nom}`.trim() : '—')
const wa = (tel: string, texte: string) => {
  const n = tel.replace(/\D/g, '').replace(/^0/, '33')
  return `https://wa.me/${n}?text=${encodeURIComponent(texte)}`
}
const messagePermanence = (date: string, creneau: Creneau, role: RolePermanence) =>
  `Assalamou alaykoum, ${formatDateLong(date)} (${libelleCreneau(creneau).toLowerCase()}), c'est vous qui ${role === 'ACCUEIL' ? 'faites l’accueil' : 'faites les do’as'}. Merci d’arriver un peu en avance. Qu'Allah vous récompense.`
/** Type de jour pour l'emploi du temps : samedi (6) ou mercredi (3) ; les jours de vacances suivent le samedi. */
const typeJour = (date: string, vacances: PeriodeVacances[]): 3 | 6 =>
  vacances.some((v) => date >= v.debut && date <= v.fin) ? 6 : (new Date(`${date}T12:00:00`).getDay() as 3 | 6)
const joursDeCours = (debut: string, nb: number, vacances: PeriodeVacances[]) => {
  const out: string[] = []
  for (let d = debut, i = 0; i < nb; i++, d = plusJours(d, 1)) if (estJourDeCours(d, vacances)) out.push(d)
  return out
}

/**
 * Accueil et do'as de chaque demi-journée : le directeur (ou une professeure qui a ses droits) désigne la personne en charge
 * et la prévient sur WhatsApp ; rappel automatique la veille (notification + e-mail). Pour la direction : présences
 * (calendrier vert / rouge par professeure), effectifs du jour (remplacements, fusions de classes), emploi du temps, contacts.
 */
export default function PlanningPage() {
  const gere = useGereEffectifs()
  const [onglet, setOnglet] = useState<'planning' | 'presences' | 'effectifs' | 'edt' | 'contacts'>('planning')
  return (
    <>
      <TopBar title={gere ? 'Planning & effectifs' : 'Accueil & do’as'} />
      <div className="mx-auto max-w-3xl space-y-3 px-4 lg:mx-0 lg:px-8">
        {onglet === 'planning' && <Planning gere={gere} />}
        {onglet === 'presences' && gere && <Presences />}
        {onglet === 'effectifs' && gere && <Effectifs />}
        {onglet === 'edt' && gere && <EmploiDuTemps />}
        {onglet === 'contacts' && gere && <Contacts />}
        {gere && (
          // Onglets toujours visibles : fixés en bas de l'écran (au-dessus de la barre de navigation sur téléphone)
          <ActionBar>
            <div className="-mx-1 w-full overflow-x-auto px-1">
              <Segmented label="Rubrique" value={onglet} onChange={setOnglet} className="w-full min-w-[34rem]"
                options={[{ value: 'planning', label: 'Accueil & do’as' }, { value: 'presences', label: 'Présences' }, { value: 'effectifs', label: 'Par jour' },
                  { value: 'edt', label: 'Emploi du temps' }, { value: 'contacts', label: 'Contacts' }]} />
            </div>
          </ActionBar>
        )}
      </div>
    </>
  )
}

// ------------------------------------------------------------------ Accueil / do'as (désignés par la direction)
function Planning({ gere }: { gere: boolean }) {
  const me = useSession()
  const toast = useToast()
  const vacances = useVacances().data ?? []
  const debut = aujourdhui(), fin = plusJours(debut, 62)
  const planning = usePlanning(debut, fin)
  const contacts = useContactsProfs()
  const edt = useEmploiDuTemps()
  const absences = useAbsencesProfs(debut, fin)
  const actions = useActionsEffectifs()
  const [choix, setChoix] = useState<{ date: string; creneau: Creneau; role: RolePermanence; actuel: string | null } | null>(null)
  const jours = useMemo(() => joursDeCours(debut, 63, vacances), [debut, vacances])
  const trouve = (d: string, c: Creneau, r: RolePermanence) => planning.data?.find((p) => p.date_seance === d && p.creneau === c && p.role === r)
  const contact = (id: string | null) => contacts.data?.find((c) => c.id === id)
  const absente = (id: string | null, d: string, c: Creneau) => !!id && !!absences.data?.some((a) => a.prof_id === id && a.date_absence === d && a.creneau === c)

  return (
    <>
      <p className="rounded-xl bg-info-soft p-3 text-sm">
        À chaque demi-journée, une professeure arrive en avance pour l’<b>accueil</b> et une autre fait les <b>do’as</b>.
        {gere ? ' Choisissez-les avec « Ajouter », puis prévenez-les avec « Message » (WhatsApp).' : ' La direction désigne les personnes en charge.'}
        {' '}La veille, la personne désignée reçoit aussi un rappel (notification de l’appli et e-mail).
      </p>
      {!planning.data && !planning.error ? <ListSkeleton rows={5} /> : jours.length === 0
        ? <EmptyState icon={CalendarClock} title="Aucun jour de cours dans les 9 prochaines semaines" />
        : (
          <ul className="space-y-2">
            {jours.map((date) => (
              <li key={date} className="rounded-2xl bg-surface p-3 ring-1 ring-line">
                <p className="mb-1.5 font-semibold first-letter:uppercase">{formatDateLong(date)}</p>
                <div className="grid gap-2 sm:grid-cols-2">
                  {CRENEAUX.map((c) => (
                    <div key={c} className="rounded-xl bg-surface-2 p-2 text-sm">
                      <p className="mb-1 text-xs font-semibold text-muted">{libelleCreneau(c)}</p>
                      {(['ACCUEIL', 'DOUA'] as const).map((r) => {
                        const p = trouve(date, c, r)
                        const id = p?.prof_id ?? null
                        const moi = id === me.real_id
                        const tel = contact(id)?.telephone
                        const abs = absente(id, date, c)
                        return (
                          <div key={r} className={`flex items-center gap-1.5 rounded-lg px-1.5 py-1 ${moi ? 'bg-primary/10 font-semibold' : ''}`}>
                            <span className="w-14 shrink-0 text-muted">{ROLES[r]}</span>
                            <span className={`min-w-0 flex-1 break-words ${id ? '' : 'italic text-muted'}`}>
                              {p?.prof ?? 'À désigner'}{moi && ' (vous)'}
                              {abs && <span className="block text-xs font-semibold text-danger">absente ce jour : à remplacer</span>}
                            </span>
                            {gere && id && (
                              tel
                                ? <a href={wa(tel, messagePermanence(date, c, r))} target="_blank" rel="noreferrer" title="Envoyer le message WhatsApp"
                                    className="pressable inline-flex min-h-8 items-center gap-1 rounded-lg bg-success/10 px-2 text-xs font-semibold text-success"><MessageCircle aria-hidden size={15} />Message</a>
                                : <span title="Pas de téléphone : à ajouter dans « Contacts »" className="inline-flex min-h-8 items-center gap-1 rounded-lg px-2 text-xs text-muted opacity-60"><MessageCircle aria-hidden size={15} />Message</span>
                            )}
                            {gere && (
                              <button type="button" onClick={() => setChoix({ date, creneau: c, role: r, actuel: id })}
                                className="pressable inline-flex min-h-8 items-center gap-1 rounded-lg bg-surface px-2 text-xs font-semibold text-primary ring-1 ring-line">
                                {id ? <><Pencil aria-hidden size={14} />Modifier</> : <><Plus aria-hidden size={14} />Ajouter</>}
                              </button>
                            )}
                          </div>
                        )
                      })}
                    </div>
                  ))}
                </div>
              </li>
            ))}
          </ul>
        )}
      <ChoixSheet choix={choix} contacts={contacts.data ?? []} edt={edt.data ?? []} absences={absences.data ?? []} vacances={vacances}
        autre={choix ? trouve(choix.date, choix.creneau, choix.role === 'ACCUEIL' ? 'DOUA' : 'ACCUEIL')?.prof_id ?? null : null}
        onClose={() => setChoix(null)}
        onSave={async (profId) => {
          await actions.choisir(choix!.date, choix!.creneau, choix!.role, profId)
          setChoix(null); toast.show(profId ? 'Personne en charge enregistrée.' : 'Retiré.')
        }} />
    </>
  )
}

/** Choix de la personne en charge : les présentes de ce créneau d'abord ; les absentes ne sont pas proposées. */
function ChoixSheet({ choix, contacts, edt, absences, vacances, autre, onClose, onSave }: {
  choix: { date: string; creneau: Creneau; role: RolePermanence; actuel: string | null } | null
  contacts: ContactProf[]; edt: EdtLigne[]; absences: AbsenceProf[]; vacances: PeriodeVacances[]; autre: string | null
  onClose: () => void; onSave: (id: string | null) => Promise<void>
}) {
  const [err, setErr] = useState<string | null>(null)
  const [envoi, setEnvoi] = useState(false)
  if (!choix) return <BottomSheet open={false} onOpenChange={() => onClose()} title="">{null}</BottomSheet>
  const tj = typeJour(choix.date, vacances)
  const autreCreneau: Creneau = choix.creneau === 'MATIN' ? 'APRES_MIDI' : 'MATIN'
  const vient = (id: string, c: Creneau) => edt.some((e) => e.prof_id === id && e.jour === tj && e.creneau === c)
    && !absences.some((a) => a.prof_id === id && a.date_absence === choix.date && a.creneau === c)
  const remplace = (id: string, c: Creneau) => absences.some((a) => a.remplacante_id === id && a.date_absence === choix.date && a.creneau === c)
  const ici = (id: string) => vient(id, choix.creneau) || remplace(id, choix.creneau)
  const absenteIci = (id: string) => absences.some((a) => a.prof_id === id && a.date_absence === choix.date && a.creneau === choix.creneau)
  const liste = contacts.filter((c) => c.actif && !absenteIci(c.id) && c.id !== autre)
    .map((c) => ({ c, ici: ici(c.id), complete: ici(c.id) && (vient(c.id, autreCreneau) || remplace(c.id, autreCreneau)) }))
    .sort((a, b) => Number(b.ici) - Number(a.ici) || Number(a.complete) - Number(b.complete) || nomProf(a.c).localeCompare(nomProf(b.c)))
  const choisir = async (id: string | null) => {
    setEnvoi(true); setErr(null)
    try { await onSave(id) } catch (e) { setErr((e as Error).message) } finally { setEnvoi(false) }
  }
  return (
    <BottomSheet open onOpenChange={(o) => { if (!o) { onClose(); setErr(null) } }}
      title={`${ROLES[choix.role]} · ${libelleCreneau(choix.creneau)}`} description={formatDateLong(choix.date)}>
      <div className="space-y-2">
        <p className="text-xs text-muted">Les professeures présentes à ce créneau sont en haut ; les absentes ne sont pas proposées.</p>
        <ul className="max-h-[55vh] divide-y divide-line overflow-y-auto rounded-xl ring-1 ring-line">
          {liste.map(({ c, ici: present, complete }) => (
            <li key={c.id}>
              <button type="button" disabled={envoi} onClick={() => void choisir(c.id)}
                className={`pressable flex w-full items-center gap-2 px-3 py-2.5 text-start text-sm ${c.id === choix.actuel ? 'bg-primary/10 font-semibold' : ''}`}>
                <span className="min-w-0 flex-1">{nomProf(c)} <span className="text-xs text-muted">· {STATUTS[c.statut_prof ?? 'PROFESSEUR']}</span></span>
                {present
                  ? <span className={`rounded-md px-1.5 text-xs ${complete ? 'bg-warning-soft text-warning' : 'bg-success-soft text-success'}`}>{complete ? 'journée complète' : 'présente'}</span>
                  : <span className="text-xs text-muted">pas prévue</span>}
              </button>
            </li>
          ))}
        </ul>
        {err && <p role="alert" className="text-sm text-danger">{err}</p>}
        {choix.actuel && <Button block variant="ghost" disabled={envoi} onClick={() => void choisir(null)}>Retirer la personne en charge</Button>}
      </div>
    </BottomSheet>
  )
}

// ------------------------------------------------------------------ Présences : calendrier vert / rouge par professeure
const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre']
function Presences() {
  const contacts = useContactsProfs()
  const edt = useEmploiDuTemps()
  const [prof, setProf] = useState<ContactProf | null>(null)
  return (
    <>
      <p className="rounded-xl bg-info-soft p-3 text-sm">
        Touchez une professeure pour ouvrir son calendrier : <b className="text-success">vert = présente</b>, <b className="text-danger">rouge = absente</b>.
        Un toucher change l’état. Pour indiquer une remplaçante, passez par l’onglet « Par jour ».
      </p>
      <Async data={contacts.data} error={contacts.error} isLoading={contacts.isLoading} onRetry={() => void contacts.mutate()} skeleton={<ListSkeleton rows={6} />}
        isEmpty={(d) => d.length === 0} empty={<EmptyState icon={CalendarClock} title="Aucun professeur" />}>
        {(liste) => (
          <ul className="divide-y divide-line overflow-hidden rounded-2xl bg-surface ring-1 ring-line">
            {liste.filter((c) => c.actif).map((c) => {
              const n = (edt.data ?? []).filter((e) => e.prof_id === c.id).length
              return (
                <li key={c.id}>
                  <button type="button" onClick={() => setProf(c)} className="pressable flex w-full items-center gap-3 px-3 py-3 text-start">
                    <span className="min-w-0 flex-1 font-medium">{nomProf(c)} <span className="text-xs font-normal text-muted">· {STATUTS[c.statut_prof ?? 'PROFESSEUR']}</span></span>
                    <span className="text-xs text-muted">{n ? `${n} demi-journée(s) / semaine` : 'pas d’emploi du temps'}</span>
                    <ChevronRight aria-hidden size={18} className="text-muted" />
                  </button>
                </li>
              )
            })}
          </ul>
        )}
      </Async>
      <CalendrierPresence prof={prof} onClose={() => setProf(null)} />
    </>
  )
}

function CalendrierPresence({ prof, onClose }: { prof: ContactProf | null; onClose: () => void }) {
  const toast = useToast()
  const vacances = useVacances().data ?? []
  const edt = useEmploiDuTemps()
  const contacts = useContactsProfs()
  const actions = useActionsEffectifs()
  const [mois, setMois] = useState(() => aujourdhui().slice(0, 7))
  const debut = `${mois}-01`
  const fin = iso(new Date(Number(mois.slice(0, 4)), Number(mois.slice(5, 7)), 0))
  const absences = useAbsencesProfs(debut, fin)
  const [enCours, setEnCours] = useState<string | null>(null)
  const changerMois = (k: number) => { const d = new Date(Number(mois.slice(0, 4)), Number(mois.slice(5, 7)) - 1 + k, 1); setMois(iso(d).slice(0, 7)) }
  const jours = joursDeCours(debut, Number(fin.slice(8)), vacances)
  const creneauxDe = (date: string) => CRENEAUX.filter((c) => (edt.data ?? []).some((e) => e.prof_id === prof?.id && e.jour === typeJour(date, vacances) && e.creneau === c))
  const absence = (date: string, c: Creneau) => absences.data?.find((a) => a.prof_id === prof?.id && a.date_absence === date && a.creneau === c)
  const nom = (id: string | null) => nomProf(contacts.data?.find((x) => x.id === id))
  const [a, m] = [Number(mois.slice(0, 4)), Number(mois.slice(5, 7))]
  return (
    <BottomSheet open={!!prof} onOpenChange={(o) => !o && onClose()} title={prof ? `Présences · ${nomProf(prof)}` : ''}>
      {prof && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <Button variant="ghost" size="sm" onClick={() => changerMois(-1)} aria-label="Mois précédent"><ChevronLeft aria-hidden size={18} /></Button>
            <span className="font-semibold capitalize">{MOIS[m - 1]} {a}</span>
            <Button variant="ghost" size="sm" onClick={() => changerMois(1)} aria-label="Mois suivant"><ChevronRight aria-hidden size={18} /></Button>
          </div>
          {!(edt.data ?? []).some((e) => e.prof_id === prof.id) && (
            <p className="rounded-xl bg-warning-soft p-2 text-sm">Pas d’emploi du temps : renseignez d’abord ses demi-journées dans « Emploi du temps ».</p>
          )}
          <ul className="space-y-1.5">
            {jours.map((date) => {
              const cs = creneauxDe(date)
              if (!cs.length) return null
              return (
                <li key={date} className="flex items-center gap-2 text-sm">
                  <span className="w-28 shrink-0 first-letter:uppercase">{new Date(`${date}T12:00:00`).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' })}</span>
                  <div className="grid flex-1 grid-cols-2 gap-1.5">
                    {CRENEAUX.map((c) => {
                      if (!cs.includes(c)) return <span key={c} />
                      const ab = absence(date, c)
                      const cle = `${date}${c}`
                      return (
                        <button key={c} type="button" disabled={enCours === cle}
                          onClick={async () => {
                            setEnCours(cle)
                            try { await actions.presence(prof.id, date, c, !!ab) } catch (e) { toast.show((e as Error).message, { tone: 'error' }) } finally { setEnCours(null) }
                          }}
                          className={`pressable min-h-11 rounded-xl px-2 text-start text-xs font-semibold text-white ${ab ? 'bg-danger' : 'bg-success'} ${enCours === cle ? 'opacity-60' : ''}`}>
                          {libelleCreneau(c)} : {ab ? 'absente' : 'présente'}
                          {ab?.remplacante_id && <span className="block font-normal">remplacée par {nom(ab.remplacante_id)}</span>}
                        </button>
                      )
                    })}
                  </div>
                </li>
              )
            })}
          </ul>
          {jours.every((d) => !creneauxDe(d).length) && <p className="text-sm text-muted">Aucun cours prévu pour elle ce mois-ci.</p>}
        </div>
      )}
    </BottomSheet>
  )
}

// ------------------------------------------------------------------ Effectifs du jour
function Effectifs() {
  const toast = useToast()
  const vacances = useVacances().data ?? []
  const [date, setDate] = useState(() => {
    let d = aujourdhui()
    for (let i = 0; i < 14 && !estJourDeCours(d, vacances); i++) d = plusJours(d, 1)
    return d
  })
  const suivant = () => { let d = plusJours(date, 1); for (let i = 0; i < 120 && !estJourDeCours(d, vacances); i++) d = plusJours(d, 1); setDate(d) }
  const precedent = () => setDate(jourPrecedent(date, vacances) ?? date)
  const edt = useEmploiDuTemps()
  const absences = useAbsencesProfs(date, date)
  const contacts = useContactsProfs()
  const classes = useAllClasses()
  const planning = usePlanning(date, date)
  const actions = useActionsEffectifs()
  const [absence, setAbsence] = useState<{ prof: string; creneau: Creneau; a?: AbsenceProf } | null>(null)
  const [calendrier, setCalendrier] = useState<ContactProf | null>(null)
  const j = new Date(`${date}T12:00:00`).getDay()
  const typeJour = vacances.some((v) => date >= v.debut && date <= v.fin) ? 6 : (j as 3 | 6)
  const nom = (id: string | null) => nomProf(contacts.data?.find((c) => c.id === id))
  const classe = (id: string | null) => (id ? classes.data?.find((c) => c.id === id)?.nom_classe ?? '?' : 'sans classe fixe')
  const lignes = (c: Creneau) => (edt.data ?? []).filter((e) => e.jour === typeJour && e.creneau === c)
  const absenceDe = (prof: string, c: Creneau) => absences.data?.find((a) => a.prof_id === prof && a.creneau === c)
  // Classe déjà tenue par la remplaçante sur ce créneau = fusion
  const fusion = (rempl: string | null, c: Creneau) => rempl ? lignes(c).find((e) => e.prof_id === rempl && !absenceDe(rempl, c)) : undefined

  return (
    <>
      <div className="flex items-center justify-between gap-2 text-sm">
        <Button variant="ghost" size="sm" onClick={precedent}><ChevronLeft aria-hidden size={18} />Précédent</Button>
        <span className="text-center font-semibold first-letter:uppercase">{formatDateLong(date)}</span>
        <Button variant="ghost" size="sm" onClick={suivant}>Suivant<ChevronRight aria-hidden size={18} /></Button>
      </div>
      <Async data={edt.data} error={edt.error} isLoading={edt.isLoading} onRetry={() => void edt.mutate()} skeleton={<ListSkeleton rows={4} />}
        isEmpty={(d) => d.length === 0} empty={<EmptyState icon={CalendarClock} title="Emploi du temps vide">Remplissez d’abord l’onglet « Emploi du temps ».</EmptyState>}>
        {() => (
          <div className="space-y-3">
            {CRENEAUX.map((c) => {
              const perm = (planning.data ?? []).filter((p) => p.creneau === c)
              return (
                <section key={c} className="rounded-2xl bg-surface p-3 ring-1 ring-line">
                  <h2 className="mb-1 font-semibold">{libelleCreneau(c)}</h2>
                  <p className="mb-2 text-xs text-muted">
                    {(['ACCUEIL', 'DOUA'] as const).map((r) => `${ROLES[r]} : ${perm.find((p) => p.role === r)?.prof ?? 'à désigner'}`).join(' · ')}
                  </p>
                  {lignes(c).length === 0 && <p className="text-sm text-muted">Personne de prévu à l’emploi du temps.</p>}
                  <ul className="divide-y divide-line">
                    {lignes(c).sort((a, b) => nom(a.prof_id).localeCompare(nom(b.prof_id))).map((e) => {
                      const a = absenceDe(e.prof_id, c)
                      const f = a && fusion(a.remplacante_id, c)
                      return (
                        <li key={e.prof_id} className="flex items-center gap-2 py-2 text-sm">
                          <span className="min-w-0 flex-1">
                            <button type="button" onClick={() => setCalendrier(contacts.data?.find((x) => x.id === e.prof_id) ?? null)}
                              className={`pressable block text-start font-medium underline decoration-dotted ${a ? 'text-danger line-through' : ''}`}>{nom(e.prof_id)}</button>
                            <span className="text-xs text-muted">{classe(e.class_id)}</span>
                            {a && (
                              <span className="block text-xs">
                                {a.remplacante_id ? <>Remplacée par <b>{nom(a.remplacante_id)}</b></> : <b className="text-danger">Non remplacée</b>}
                                {a.motif && <> · {a.motif}</>}
                                {f && <span className="mt-0.5 flex items-center gap-1 text-warning"><TriangleAlert aria-hidden size={14} />Classes fusionnées : {classe(f.class_id)} + {classe(e.class_id)}</span>}
                              </span>
                            )}
                          </span>
                          <Button size="sm" variant={a ? 'secondary' : 'ghost'} onClick={() => setAbsence({ prof: e.prof_id, creneau: c, a })}>
                            <UserX aria-hidden size={16} />{a ? 'Modifier' : 'Absente'}
                          </Button>
                        </li>
                      )
                    })}
                  </ul>
                </section>
              )
            })}
          </div>
        )}
      </Async>
      <AbsenceSheet cible={absence} date={date} contacts={contacts.data ?? []} lignes={absence ? lignes(absence.creneau) : []} classe={classe}
        onClose={() => setAbsence(null)}
        onSave={async (motif, rempl) => {
          await actions.saveAbsence({ id: absence!.a?.id, prof_id: absence!.prof, date_absence: date, creneau: absence!.creneau, motif: motif || null, remplacante_id: rempl })
          setAbsence(null); toast.show('Absence enregistrée.')
        }}
        onDelete={absence?.a ? async () => { await actions.deleteAbsence(absence.a!.id); setAbsence(null); toast.show('Absence retirée.') } : undefined} />
      <CalendrierPresence prof={calendrier} onClose={() => setCalendrier(null)} />
    </>
  )
}

function AbsenceSheet({ cible, date, contacts, lignes, classe, onClose, onSave, onDelete }: {
  cible: { prof: string; creneau: Creneau; a?: AbsenceProf } | null; date: string; contacts: ContactProf[]; lignes: EdtLigne[]
  classe: (id: string | null) => string; onClose: () => void; onSave: (motif: string, rempl: string | null) => Promise<void>; onDelete?: () => Promise<void>
}) {
  const [motif, setMotif] = useState('')
  const [rempl, setRempl] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const [ouvert, setOuvert] = useState<string | null>(null)
  const cle = cible ? `${cible.prof}${cible.creneau}${date}` : null
  if (cle !== ouvert) { setOuvert(cle); setMotif(cible?.a?.motif ?? ''); setRempl(cible?.a?.remplacante_id ?? ''); setErr(null) }
  const occupee = rempl ? lignes.find((e) => e.prof_id === rempl) : undefined
  const absente = lignes.find((e) => e.prof_id === cible?.prof)
  return (
    <BottomSheet open={!!cible} onOpenChange={(o) => !o && onClose()}
      title={cible ? `Absence · ${nomProf(contacts.find((c) => c.id === cible.prof))}` : ''} description={cible ? `${formatDateLong(date)} · ${libelleCreneau(cible.creneau)}` : undefined}>
      {cible && (
        <div className="space-y-3">
          <TextField label="Motif (facultatif)" value={motif} maxLength={200} onChange={(e) => setMotif(e.target.value)} />
          <SelectField label="Remplacée par" value={rempl} onChange={(e) => setRempl(e.target.value)}>
            <option value="">Non remplacée</option>
            {contacts.filter((c) => c.actif && c.id !== cible.prof).map((c) => <option key={c.id} value={c.id}>{nomProf(c)}</option>)}
          </SelectField>
          {occupee && (
            <p className="flex gap-2 rounded-xl bg-warning-soft p-2 text-sm"><TriangleAlert aria-hidden size={18} className="shrink-0 text-warning" />
              Elle a déjà {classe(occupee.class_id)} sur ce créneau : sa classe et {classe(absente?.class_id ?? null)} seront fusionnées (exceptionnel).</p>
          )}
          {err && <p role="alert" className="text-sm text-danger">{err}</p>}
          <Button block onClick={async () => { try { await onSave(motif.trim(), rempl || null) } catch (e) { setErr((e as Error).message) } }}>Enregistrer</Button>
          {onDelete && <Button block variant="ghost" onClick={() => void onDelete()}>Elle est finalement présente</Button>}
        </div>
      )}
    </BottomSheet>
  )
}

// ------------------------------------------------------------------ Emploi du temps
function EmploiDuTemps() {
  const toast = useToast()
  const edt = useEmploiDuTemps()
  const contacts = useContactsProfs()
  const classes = useAllClasses()
  const actions = useActionsEffectifs()
  const [prof, setProf] = useState<ContactProf | null>(null)
  const de = (id: string) => (edt.data ?? []).filter((e) => e.prof_id === id)
  const libelle = (e: EdtLigne) => `${JOURS.find((j) => j.jour === e.jour)!.nom.slice(0, 3)}. ${e.creneau === 'MATIN' ? 'matin' : 'ap.-midi'}`
  return (
    <>
      <p className="rounded-xl bg-info-soft p-3 text-sm">
        Pour chaque professeure, cochez les demi-journées où elle vient (et sa classe). Les jours de vacances suivent l’emploi du temps du samedi.
        Une professeure présente matin ET après-midi le même jour fait la journée complète : elle n’est pas désignée pour l’accueil ni les do’as.
      </p>
      <Async data={contacts.data} error={contacts.error ?? edt.error} isLoading={contacts.isLoading || edt.isLoading}
        onRetry={() => { void contacts.mutate(); void edt.mutate() }} skeleton={<ListSkeleton rows={6} />}
        isEmpty={(d) => d.length === 0} empty={<EmptyState icon={CalendarClock} title="Aucun professeur" />}>
        {(liste) => (
          <ul className="divide-y divide-line overflow-hidden rounded-2xl bg-surface ring-1 ring-line">
            {liste.filter((c) => c.actif).map((c) => {
              const l = de(c.id)
              const complete = JOURS.filter((j) => CRENEAUX.every((cr) => l.some((e) => e.jour === j.jour && e.creneau === cr)))
              return (
                <li key={c.id}>
                  <button type="button" onClick={() => setProf(c)} className="pressable flex w-full items-center gap-3 px-3 py-2.5 text-start">
                    <span className="min-w-0 flex-1">
                      <span className="block font-medium">{nomProf(c)} <span className="text-xs font-normal text-muted">· {STATUTS[c.statut_prof ?? 'PROFESSEUR']}</span></span>
                      <span className="text-xs text-muted">{l.length ? l.sort((a, b) => b.jour - a.jour || a.creneau.localeCompare(b.creneau)).map((e) => `${libelle(e)} (${e.class_id ? classes.data?.find((x) => x.id === e.class_id)?.nom_classe ?? '?' : '—'})`).join(' · ') : 'Non renseigné'}</span>
                    </span>
                    {complete.length > 0 && <span className="rounded-md bg-warning-soft px-1.5 text-xs text-warning">Journée complète ({complete.map((j) => j.nom.toLowerCase()).join(', ')})</span>}
                  </button>
                </li>
              )
            })}
          </ul>
        )}
      </Async>
      <EdtSheet prof={prof} lignes={prof ? de(prof.id) : []} classes={classes.data ?? []} onClose={() => setProf(null)}
        onSave={async (l) => { await actions.saveEdt(prof!.id, l); setProf(null); toast.show('Emploi du temps enregistré.') }} />
    </>
  )
}

function EdtSheet({ prof, lignes, classes, onClose, onSave }: {
  prof: ContactProf | null; lignes: EdtLigne[]; classes: { id: string; nom_classe: string }[]; onClose: () => void
  onSave: (l: Omit<EdtLigne, 'prof_id'>[]) => Promise<void>
}) {
  const [v, setV] = useState<Record<string, string>>({})
  const [ouvert, setOuvert] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)
  if ((prof?.id ?? null) !== ouvert) {
    setOuvert(prof?.id ?? null); setErr(null)
    setV(Object.fromEntries(lignes.map((e) => [`${e.jour}-${e.creneau}`, e.class_id ?? 'SANS'])))
  }
  return (
    <BottomSheet open={!!prof} onOpenChange={(o) => !o && onClose()} title={prof ? `Emploi du temps · ${nomProf(prof)}` : ''}>
      {prof && (
        <div className="space-y-3">
          {JOURS.map((j) => (
            <fieldset key={j.jour} className="grid grid-cols-2 gap-3">
              <legend className="col-span-2 mb-1 text-sm font-semibold text-muted">{j.nom}</legend>
              {CRENEAUX.map((c) => (
                <SelectField key={c} label={libelleCreneau(c)} value={v[`${j.jour}-${c}`] ?? ''} onChange={(e) => setV({ ...v, [`${j.jour}-${c}`]: e.target.value })}>
                  <option value="">Ne vient pas</option>
                  <option value="SANS">Vient, sans classe fixe</option>
                  {classes.map((cl) => <option key={cl.id} value={cl.id}>{cl.nom_classe}</option>)}
                </SelectField>
              ))}
            </fieldset>
          ))}
          {err && <p role="alert" className="text-sm text-danger">{err}</p>}
          <Button block onClick={async () => {
            try {
              await onSave(Object.entries(v).filter(([, x]) => x).map(([k, x]) => {
                const [jour, creneau] = k.split('-') as [string, Creneau]
                return { jour: Number(jour) as 3 | 6, creneau, class_id: x === 'SANS' ? null : x }
              }))
            } catch (e) { setErr((e as Error).message) }
          }}>Enregistrer</Button>
        </div>
      )}
    </BottomSheet>
  )
}

// ------------------------------------------------------------------ Contacts
function Contacts() {
  const contacts = useContactsProfs()
  return (
    <>
      <p className="rounded-xl bg-info-soft p-3 text-sm">
        L’e-mail sert au rappel de la veille (en plus de la notification de l’appli) ; le téléphone permet de prévenir sur WhatsApp
        depuis le planning (bouton vert). Sans e-mail ni appli installée, la professeure n’est pas prévenue automatiquement.
      </p>
      <Async {...contacts} onRetry={() => void contacts.mutate()} skeleton={<ListSkeleton rows={6} />} isEmpty={(d) => d.length === 0}
        empty={<EmptyState icon={CalendarClock} title="Aucun professeur" />}>
        {(liste) => <ul className="space-y-2">{liste.filter((c) => c.actif).map((c) => <ContactLigne key={c.id} c={c} />)}</ul>}
      </Async>
    </>
  )
}

function ContactLigne({ c }: { c: ContactProf }) {
  const toast = useToast()
  const actions = useActionsEffectifs()
  const [email, setEmail] = useState(c.email_contact ?? '')
  const [tel, setTel] = useState(c.telephone ?? '')
  const modifie = email !== (c.email_contact ?? '') || tel !== (c.telephone ?? '')
  return (
    <li className="space-y-2 rounded-2xl bg-surface p-3 ring-1 ring-line">
      <p className="font-medium">{nomProf(c)} <span className="text-xs font-normal text-muted">· {STATUTS[c.statut_prof ?? 'PROFESSEUR']}</span> {!c.email_contact && !c.telephone && <span className="ms-1 text-xs text-danger">aucun contact</span>}</p>
      <div className="grid gap-2 sm:grid-cols-[1fr_12rem_auto]">
        <TextField label="E-mail" type="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        <TextField label="Téléphone" type="tel" inputMode="tel" value={tel} onChange={(e) => setTel(e.target.value)} />
        <Button className="self-end" disabled={!modifie} onClick={async () => {
          try { await actions.saveContact(c.id, email, tel); toast.show('Contact enregistré.') } catch (e) { toast.show((e as Error).message, { tone: 'error' }) }
        }}>Enregistrer</Button>
      </div>
    </li>
  )
}
