import { CheckCircle2, CircleAlert } from 'lucide-react'
import { useMemo, useState } from 'react'
import { TopBar } from '../../components/shell/TopBar'
import { MissingPhoneSheet } from '../../components/teacher/MissingPhone'
import { Badge } from '../../components/ui/Badge'
import { BottomSheet } from '../../components/ui/BottomSheet'
import { Button } from '../../components/ui/Button'
import { SelectField, TextField } from '../../components/ui/Field'
import { Segmented } from '../../components/ui/Segmented'
import { Async, EmptyState, ListSkeleton } from '../../components/ui/States'
import { useToast } from '../../components/ui/Toast'
import { todayIso } from '../../lib/format'
import { genreClass } from '../../lib/genre'
import { useSession } from '../../lib/hooks/session'
import { useCreateChangeRequest } from '../../lib/hooks/teacher'
import { useMissingInfo } from '../../lib/hooks/vieEleve'
import { t } from '../../lib/i18n'
import type { InfoManquante, RosterEntry } from '../../lib/types'

const manques = (e: InfoManquante) => [
  !e.date_naissance && 'Date de naissance', !e.genre && 'Fille / garçon',
  e.sans_famille ? 'Famille' : e.sans_telephone && 'Téléphone',
].filter(Boolean) as string[]

/**
 * « ⚠️ Infos manquantes » : les mou'allimas complètent directement ce qui est vide (date de naissance, fille/garçon) ;
 * un numéro de téléphone ou une famille manquants passent par une demande validée par le secrétariat.
 */
export default function MissingInfoPage() {
  const me = useSession()
  const liste = useMissingInfo()
  const createRequest = useCreateChangeRequest()
  const toast = useToast()
  const [classe, setClasse] = useState('')
  const [ouvert, setOuvert] = useState<InfoManquante | null>(null)
  const [numero, setNumero] = useState<RosterEntry | null>(null)

  // Un élève inscrit dans 2 classes (ex. HIFDH) n'apparaît qu'une fois par classe choisie
  const classes = useMemo(() => [...new Set((liste.data ?? []).map((e) => e.classe))], [liste.data])
  const lignes = useMemo(() => {
    const vus = new Set<string>()
    return (liste.data ?? []).filter((e) => (classe ? e.classe === classe : !vus.has(e.student_id) && vus.add(e.student_id)))
  }, [liste.data, classe])
  const parClasse = useMemo(() => {
    const m = new Map<string, InfoManquante[]>()
    for (const e of lignes) m.set(e.classe, [...(m.get(e.classe) ?? []), e])
    return [...m]
  }, [lignes])

  return (
    <>
      <TopBar title="⚠️ Infos manquantes" back="/classes" subtitle={liste.data ? `${lignes.length} élève(s) à compléter` : undefined} />
      <div className="mx-auto max-w-2xl space-y-3 px-4 lg:mx-0 lg:px-8">
        <p className="rounded-xl bg-info-soft p-3 text-sm">
          Complétez ce que vous savez : la date de naissance et fille/garçon sont enregistrés tout de suite.
          Pour un numéro de téléphone, le secrétariat valide votre demande.
        </p>
        {classes.length > 1 && (
          <SelectField label="Classe" value={classe} onChange={(e) => setClasse(e.target.value)}>
            <option value="">Toutes les classes</option>
            {classes.map((c) => <option key={c} value={c}>{c}</option>)}
          </SelectField>
        )}
        <Async {...liste} onRetry={() => void liste.mutate()} skeleton={<ListSkeleton rows={6} />}
          isEmpty={(d) => d.length === 0} empty={<EmptyState icon={CheckCircle2} title="Aucune information manquante 👍" />}>
          {() => (
            <div className="space-y-4">
              {parClasse.map(([nom, eleves]) => (
                <section key={nom}>
                  <h2 className="mb-1.5 px-1 text-sm font-semibold text-muted">{nom} · {eleves.length}</h2>
                  <ul className="space-y-2">
                    {eleves.map((e) => (
                      <li key={`${e.student_id}-${e.class_id}`}>
                        <button type="button" onClick={() => (e.date_naissance && e.genre ? setNumero(roster(e)) : setOuvert(e))}
                          className="pressable flex w-full items-center gap-3 rounded-2xl bg-surface p-3 text-start ring-1 ring-line">
                          <CircleAlert aria-hidden size={20} className="shrink-0 text-warning" />
                          <span className="min-w-0 flex-1">
                            <span className={`block break-words font-semibold ${genreClass(e.genre)}`}>{e.prenom} {e.nom}</span>
                            <span className="mt-1 flex flex-wrap gap-1">{manques(e).map((m) => <Badge key={m} tone="warning">{m}</Badge>)}</span>
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          )}
        </Async>
      </div>

      <CompleterSheet eleve={ouvert} onClose={() => setOuvert(null)} lectureSeule={me.impersonating}
        onSave={async (date, genre) => {
          await liste.completer(ouvert!.student_id, date, genre)
          toast.show('Fiche complétée, merci !', { tone: 'success' })
          const e = ouvert!
          setOuvert(null)
          if (e.sans_telephone || e.sans_famille) setNumero(roster(e))
        }}
        onPhone={() => { const e = ouvert!; setOuvert(null); setNumero(roster(e)) }} />

      <MissingPhoneSheet student={numero} open={!!numero} onOpenChange={(o) => !o && setNumero(null)}
        onSubmit={async (input) => { await createRequest(input); toast.show(t('missingPhone.sent')) }} />
    </>
  )
}

const roster = (e: InfoManquante): RosterEntry =>
  ({ id: e.student_id, nom: e.nom, prenom: e.prenom, date_naissance: e.date_naissance, genre: e.genre, family: e.family })

function CompleterSheet({ eleve, onClose, onSave, onPhone, lectureSeule }: {
  eleve: InfoManquante | null; onClose: () => void; lectureSeule: boolean
  onSave: (date: string | null, genre: 'F' | 'M' | null) => Promise<void>; onPhone: () => void
}) {
  const [date, setDate] = useState('')
  const [genre, setGenre] = useState<'' | 'F' | 'M'>('')
  const [envoi, setEnvoi] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)
  const ouvrir = (o: boolean) => { if (!o) { onClose(); setDate(''); setGenre(''); setErreur(null) } }
  const rien = !(eleve && ((!eleve.date_naissance && date) || (!eleve.genre && genre)))
  return (
    <BottomSheet open={!!eleve} onOpenChange={ouvrir} title={eleve ? `${eleve.prenom} ${eleve.nom}` : ''} description={eleve?.classe}>
      {eleve && (
        <form className="space-y-4" onSubmit={async (ev) => {
          ev.preventDefault(); setEnvoi(true); setErreur(null)
          try { await onSave(!eleve.date_naissance && date ? date : null, !eleve.genre && genre ? genre : null); setDate(''); setGenre('') }
          catch (e) { setErreur((e as Error).message) } finally { setEnvoi(false) }
        }}>
          {!eleve.date_naissance && <TextField label="Date de naissance" type="date" max={todayIso()} value={date} onChange={(e) => setDate(e.target.value)} />}
          {!eleve.genre && (
            <Segmented label="Fille ou garçon" value={genre} onChange={setGenre} className="w-full"
              options={[{ value: 'F', label: 'Fille' }, { value: 'M', label: 'Garçon' }]} />
          )}
          {(eleve.sans_telephone || eleve.sans_famille) && (
            <Button variant="secondary" block onClick={onPhone}>Signaler le numéro des parents</Button>
          )}
          {erreur && <p role="alert" className="text-sm text-danger">{erreur}</p>}
          <Button type="submit" size="lg" block disabled={rien || envoi || lectureSeule}>{lectureSeule ? t('common.readOnly') : 'Enregistrer'}</Button>
        </form>
      )}
    </BottomSheet>
  )
}
