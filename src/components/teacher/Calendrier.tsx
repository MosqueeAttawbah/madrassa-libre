import { CalendarDays, Plus, Trash2 } from 'lucide-react'
import { format } from 'date-fns'
import { fr } from 'date-fns/locale'
import { useState } from 'react'
import { useSWRConfig } from 'swr'
import { api } from '../../lib/api'
import { joursDe, joursProposes } from '../../lib/creneaux'
import { formatDate } from '../../lib/format'
import { useSession } from '../../lib/hooks/session'
import { useVacances } from '../../lib/hooks/teacher'
import type { PeriodeVacances } from '../../lib/types'
import { BottomSheet } from '../ui/BottomSheet'
import { Button } from '../ui/Button'
import { TextField } from '../ui/Field'
import { ListSkeleton } from '../ui/States'
import { useToast } from '../ui/Toast'

type Brouillon = Omit<PeriodeVacances, 'id'> & { id?: string }
const libelleJour = (d: string) => format(new Date(`${d}T12:00:00`), 'EEE d MMM', { locale: fr })

/**
 * Vie scolaire → Calendrier : périodes de vacances et jours de cours (direction, administrateur).
 * Proposition par défaut : du samedi au jeudi de la 1re semaine ; jamais à partir du vendredi de la 1re semaine.
 */
export function CalendrierTab() {
  const me = useSession()
  const toast = useToast()
  const { mutate } = useSWRConfig()
  const vacances = useVacances()
  const [edition, setEdition] = useState<Brouillon | null>(null)
  const [erreur, setErreur] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const recharger = () => mutate((k) => Array.isArray(k) && k[0] === 'vacances')

  const changerDates = (b: Brouillon, debut: string, fin: string) =>
    setEdition({ ...b, debut, fin, jours: debut && fin && fin >= debut ? joursProposes(debut, fin) : [] })
  const basculer = (d: string) => setEdition((b) => b && ({ ...b, jours: b.jours.includes(d) ? b.jours.filter((x) => x !== d) : [...b.jours, d].sort() }))

  async function enregistrer() {
    if (!edition) return
    if (!edition.nom.trim() || !edition.debut || !edition.fin || edition.fin < edition.debut) return setErreur('Indiquez un nom, une date de début et une date de fin.')
    setBusy(true); setErreur(null)
    try { await api.saveVacances({ ...edition, nom: edition.nom.trim() }); await recharger(); setEdition(null); toast.show('Calendrier enregistré.') }
    catch (e) { setErreur((e as Error).message) } finally { setBusy(false) }
  }

  return (
    <div className="space-y-3">
      <p className="rounded-2xl bg-surface-2 p-3 text-sm">
        Hors vacances, il y a cours le samedi et le mercredi. Pour chaque période de vacances, cochez les jours où il y a cours
        (aucun jour coché = pas cours de toutes les vacances). Sans précision, l’appel reste possible le jour même.
      </p>
      {!me.impersonating && (
        <Button block onClick={() => { setErreur(null); setEdition({ nom: '', debut: '', fin: '', jours: [] }) }}>
          <Plus aria-hidden size={18} />Ajouter des vacances
        </Button>
      )}
      {vacances.isLoading && !vacances.data ? <ListSkeleton rows={2} /> : (
        <ul className="space-y-2">
          {(vacances.data ?? []).map((v) => (
            <li key={v.id} className="rounded-2xl bg-surface p-3 ring-1 ring-line">
              <button type="button" disabled={me.impersonating} onClick={() => { setErreur(null); setEdition({ ...v }) }} className="w-full text-start">
                <span className="flex items-center gap-2 font-semibold"><CalendarDays aria-hidden size={16} className="text-primary" />{v.nom}</span>
                <span className="block text-sm text-muted">Du {formatDate(v.debut)} au {formatDate(v.fin)}</span>
                <span className="mt-1 block text-sm">
                  {v.jours.length ? <>Cours : {v.jours.map(libelleJour).join(', ')}</> : <span className="text-muted">Pas cours pendant ces vacances</span>}
                </span>
              </button>
            </li>
          ))}
          {vacances.data?.length === 0 && <li className="text-sm text-muted">Aucune période de vacances enregistrée.</li>}
        </ul>
      )}

      <BottomSheet open={!!edition} onOpenChange={(o) => !o && setEdition(null)} title={edition?.id ? 'Modifier les vacances' : 'Nouvelles vacances'}>
        {edition && (
          <div className="space-y-3">
            <TextField label="Nom" value={edition.nom} placeholder="Vacances de la Toussaint" onChange={(e) => setEdition({ ...edition, nom: e.target.value })} />
            <div className="grid grid-cols-2 gap-2">
              <TextField label="Premier jour" type="date" value={edition.debut} onChange={(e) => changerDates(edition, e.target.value, edition.fin)} />
              <TextField label="Dernier jour" type="date" value={edition.fin} onChange={(e) => changerDates(edition, edition.debut, e.target.value)} />
            </div>
            {edition.debut && edition.fin && edition.fin >= edition.debut && (
              <fieldset>
                <legend className="mb-1 text-sm font-semibold">Jours de cours</legend>
                <p className="mb-2 text-xs text-muted">Proposition : samedi → jeudi de la 1re semaine. Touchez un jour pour l’ajouter ou le retirer.</p>
                <div className="grid grid-cols-3 gap-1.5">
                  {joursDe(edition.debut, edition.fin).map((d) => {
                    const on = edition.jours.includes(d)
                    return (
                      <button key={d} type="button" aria-pressed={on} onClick={() => basculer(d)}
                        className={`pressable min-h-10 rounded-lg px-1 text-xs font-medium ring-1 ${on ? 'bg-primary text-primary-ink ring-primary' : 'bg-surface text-muted ring-line'}`}>
                        {libelleJour(d)}
                      </button>
                    )
                  })}
                </div>
                <div className="mt-2 flex gap-2">
                  <Button variant="ghost" size="sm" onClick={() => setEdition({ ...edition, jours: [] })}>Pas cours de toutes les vacances</Button>
                  <Button variant="ghost" size="sm" onClick={() => setEdition({ ...edition, jours: joursProposes(edition.debut, edition.fin) })}>Proposition</Button>
                </div>
              </fieldset>
            )}
            {erreur && <p role="alert" className="text-sm text-danger">{erreur}</p>}
            <Button size="lg" block disabled={busy} onClick={() => void enregistrer()}>Enregistrer</Button>
            {edition.id && (
              <Button variant="danger" block onClick={async () => {
                if (!window.confirm('Supprimer ces vacances du calendrier ?')) return
                try { await api.deleteVacances(edition.id!); await recharger(); setEdition(null) } catch (e) { setErreur((e as Error).message) }
              }}><Trash2 aria-hidden size={16} />Supprimer</Button>
            )}
          </div>
        )}
      </BottomSheet>
    </div>
  )
}
