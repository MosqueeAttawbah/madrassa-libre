import { ChevronDown, Printer, Save } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useParams } from 'react-router-dom'
import { TopBar } from '../../components/shell/TopBar'
import { Button } from '../../components/ui/Button'
import { Segmented } from '../../components/ui/Segmented'
import { Async, EmptyState, ListSkeleton } from '../../components/ui/States'
import { useToast } from '../../components/ui/Toast'
import { formatDate } from '../../lib/format'
import { genreClass } from '../../lib/genre'
import { imprimer } from '../../lib/native/print'
import { useParametres, useSession } from '../../lib/hooks/session'
import { useClass, useClassGrades, useClassRoster, useNomClasse } from '../../lib/hooks/teacher'
import { LIBELLE_PERIODE, bornesPeriode, periodeCourante, useBulletins } from '../../lib/hooks/vieEleve'
import { normaliser } from '../../lib/search'
import type { Bulletin, Grade, Periode, RosterEntry } from '../../lib/types'
import { Users } from 'lucide-react'

interface Ligne { matiere: string; moyenne: number | null; nb: number; abs: boolean }

/** Moyenne /20 par matière (notes ramenées sur 20, pondérées par le coefficient). */
function moyennes(grades: Grade[], studentId: string, matieres: string[]): Ligne[] {
  return matieres.map((m) => {
    const g = grades.filter((x) => x.student_id === studentId && x.matiere === m && x.note !== null)
    const coef = g.reduce((s, x) => s + (x.coefficient || 1), 0)
    const moy = coef ? g.reduce((s, x) => s + ((x.note! / (x.bareme || 20)) * 20) * (x.coefficient || 1), 0) / coef : null
    // « abs » : aucune note dans la matière et absent à au moins une évaluation
    const abs = moy === null && grades.some((x) => x.student_id === studentId && x.matiere === m && x.absent)
    return { matiere: m, moyenne: moy === null ? null : Math.round(moy * 100) / 100, nb: g.length, abs }
  })
}
const generale = (l: Ligne[]) => {
  const v = l.filter((x) => x.moyenne !== null)
  return v.length ? Math.round((v.reduce((s, x) => s + x.moyenne!, 0) / v.length) * 100) / 100 : null
}
const note20 = (n: number | null, abs = false) => (n === null ? (abs ? 'abs' : '—') : `${n.toFixed(2).replace('.', ',')} / 20`)

/**
 * Bulletins d'une classe, par trimestre : moyennes calculées depuis les notes saisies, appréciation par matière
 * et appréciation générale par l'enseignante. Impression (ou PDF) de tous les bulletins de la classe d'un coup.
 */
export default function BulletinsPage() {
  const { classId = '' } = useParams()
  const me = useSession()
  const toast = useToast()
  const { data: p } = useParametres()
  const classe = useClass(classId)
  const nomClasse = useNomClasse()
  const roster = useClassRoster(classId)
  const grades = useClassGrades(classId)
  const [periode, setPeriode] = useState<Periode>(periodeCourante)
  const bulletins = useBulletins(classId, periode)
  const [ouvert, setOuvert] = useState<string | null>(null)
  const [seul, setSeul] = useState<string | null>(null)

  const [debut, fin] = p ? bornesPeriode(p.annee_courante, periode) : ['0000', '9999']
  const notes = useMemo(() => (grades.data ?? []).filter((g) => g.date >= debut && g.date <= fin), [grades.data, debut, fin])
  const matieres = useMemo(() => {
    const vus = new Map<string, string>()
    for (const m of [...notes.map((g) => g.matiere), ...(bulletins.data ?? []).flatMap((b) => Object.keys(b.appreciations))]) {
      if (!vus.has(normaliser(m))) vus.set(normaliser(m), m)
    }
    return [...vus.values()].sort((a, b) => a.localeCompare(b, 'fr'))
  }, [notes, bulletins.data])
  const parEleve = useMemo(() => new Map((bulletins.data ?? []).map((b) => [b.student_id, b])), [bulletins.data])
  const nomOfficiel = classe.data?.nom_classe ?? ''

  async function imprimerTout(id: string | null) {
    setSeul(id)
    await new Promise((r) => setTimeout(r, 50))
    try { await imprimer(`Bulletins ${nomOfficiel} ${LIBELLE_PERIODE[periode]}`) } catch (e) { toast.show((e as Error).message, { tone: 'error' }) }
  }

  return (
    <>
      <TopBar title="Bulletins" back={`/classes/${classId}`} subtitle={classe.data ? nomClasse(classe.data) : undefined}
        actions={<Button size="sm" className="me-1" onClick={() => void imprimerTout(null)} disabled={!roster.data?.length}>
          <Printer aria-hidden size={16} />Imprimer la classe</Button>} />
      <div className="mx-auto max-w-2xl space-y-3 px-4 print:hidden lg:mx-0 lg:px-8">
        <Segmented label="Trimestre" value={periode} onChange={setPeriode} className="w-full"
          options={(['T1', 'T2', 'T3'] as const).map((x) => ({ value: x, label: LIBELLE_PERIODE[x] }))} />
        <p className="text-xs text-muted">
          Moyennes calculées avec les notes du {formatDate(debut)} au {formatDate(fin)} ({notes.length} note(s)).
          Écrivez une appréciation par matière et une appréciation générale, puis « Imprimer la classe » (ou « Enregistrer en PDF »).
        </p>
        <Async data={roster.data} error={roster.error ?? grades.error ?? bulletins.error} isLoading={roster.isLoading || grades.isLoading || bulletins.isLoading}
          onRetry={() => { void roster.mutate(); void grades.mutate(); void bulletins.mutate() }} skeleton={<ListSkeleton rows={6} />}
          isEmpty={(d) => d.length === 0} empty={<EmptyState icon={Users} title="Aucun élève dans cette classe" />}>
          {(liste) => (
            <ul className="space-y-2">
              {liste.map((e) => (
                <EleveBulletin key={`${e.id}-${periode}`} eleve={e} classId={classId} periode={periode} matieres={matieres}
                  lignes={moyennes(notes, e.id, matieres)} bulletin={parEleve.get(e.id)} ouvert={ouvert === e.id}
                  onToggle={() => setOuvert(ouvert === e.id ? null : e.id)} lectureSeule={me.impersonating}
                  onSave={async (b) => { await bulletins.enregistrer(b); toast.show(`Bulletin de ${e.prenom} enregistré.`) }}
                  onPrint={() => void imprimerTout(e.id)} />
              ))}
            </ul>
          )}
        </Async>
      </div>

      {/* Zone imprimée : une page A4 par élève */}
      <div className="bulletins-print hidden print:block">
        {(roster.data ?? []).filter((e) => !seul || e.id === seul).map((e) => {
          const lignes = moyennes(notes, e.id, matieres)
          const b = parEleve.get(e.id)
          return (
            <article key={e.id} className="bulletin-a4 flex min-h-[297mm] w-[210mm] flex-col bg-white p-[12mm] text-[11pt] leading-snug text-black"
              style={{ fontFamily: 'Calibri, Carlito, Arial, sans-serif' }}>
              <header className="mb-4 flex items-center justify-between gap-4 border-b-2 border-[#21a04a] pb-3">
                {p?.logo_url ? <img src={p.logo_url} alt="" className="h-[20mm] w-auto" /> : <span className="text-[14pt] font-bold">{p?.nom_etablissement}</span>}
                <div className="text-end">
                  <h1 className="text-[18pt] font-bold text-[#21a04a]">Bulletin – {LIBELLE_PERIODE[periode]}</h1>
                  <p>Année scolaire {p?.annee_courante}</p>
                </div>
              </header>
              <table className="mb-4 w-full text-[11pt]"><tbody>
                <tr><td className="w-[35mm] font-bold">Élève</td><td className="text-[14pt] font-bold">{e.prenom} {e.nom}</td></tr>
                <tr><td className="font-bold">Classe</td><td>{nomOfficiel}</td></tr>
                {e.date_naissance && <tr><td className="font-bold">Né(e) le</td><td>{formatDate(e.date_naissance)}</td></tr>}
              </tbody></table>
              <table className="w-full border-collapse text-[10.5pt]">
                <thead><tr className="bg-[#21a04a] text-white" style={{ printColorAdjust: 'exact', WebkitPrintColorAdjust: 'exact' }}>
                  <th className="border border-black px-2 py-1 text-start">Matière</th>
                  <th className="w-[28mm] border border-black px-2 py-1">Moyenne</th>
                  <th className="border border-black px-2 py-1 text-start">Appréciation</th>
                </tr></thead>
                <tbody>
                  {lignes.map((l) => (
                    <tr key={l.matiere}>
                      <td className="border border-black px-2 py-1.5 align-top font-semibold">{l.matiere}</td>
                      <td className="border border-black px-2 py-1.5 text-center align-top">{note20(l.moyenne, l.abs)}</td>
                      <td className="border border-black px-2 py-1.5 align-top">{b?.appreciations[l.matiere] ?? ''}</td>
                    </tr>
                  ))}
                  {lignes.length === 0 && <tr><td colSpan={3} className="border border-black px-2 py-3 text-center italic">Aucune note ce trimestre</td></tr>}
                  <tr className="font-bold"><td className="border border-black px-2 py-1.5">Moyenne générale</td><td className="border border-black px-2 py-1.5 text-center">{note20(generale(lignes))}</td><td className="border border-black" /></tr>
                </tbody>
              </table>
              <section className="mt-4 min-h-[35mm] rounded border border-black p-2">
                <h2 className="font-bold">Appréciation générale</h2>
                <p className="mt-1 whitespace-pre-line">{b?.appreciation_generale ?? ''}</p>
              </section>
              <div className="mt-6 grid grid-cols-3 gap-4 text-[10pt]">
                {['L’enseignant(e)', 'La direction', 'Signature des parents'].map((x) => <div key={x} className="h-[25mm] border-t border-black pt-1 text-center">{x}</div>)}
              </div>
              <footer className="mt-auto text-center font-serif text-[9.5pt]">
                <p>{[p?.nom_etablissement, p?.nom_association].filter(Boolean).join(' / ')}</p>
                <p>{[p?.adresse, p?.telephone_contact, p?.email_contact].filter(Boolean).join(' · ')}</p>
              </footer>
            </article>
          )
        })}
      </div>
    </>
  )
}

function EleveBulletin({ eleve, classId, periode, matieres, lignes, bulletin, ouvert, onToggle, onSave, onPrint, lectureSeule }: {
  eleve: RosterEntry; classId: string; periode: Periode; matieres: string[]; lignes: Ligne[]; bulletin?: Bulletin
  ouvert: boolean; onToggle: () => void; onSave: (b: Bulletin) => Promise<void>; onPrint: () => void; lectureSeule: boolean
}) {
  const [app, setApp] = useState<Record<string, string>>(bulletin?.appreciations ?? {})
  const [gen, setGen] = useState(bulletin?.appreciation_generale ?? '')
  const [envoi, setEnvoi] = useState(false)
  useEffect(() => { setApp(bulletin?.appreciations ?? {}); setGen(bulletin?.appreciation_generale ?? '') }, [bulletin])
  const modifie = JSON.stringify(app) !== JSON.stringify(bulletin?.appreciations ?? {}) || gen !== (bulletin?.appreciation_generale ?? '')
  const rempli = !!bulletin?.appreciation_generale
  const moy = generale(lignes)
  return (
    <li className="rounded-2xl bg-surface ring-1 ring-line">
      <button type="button" onClick={onToggle} aria-expanded={ouvert} className="pressable flex w-full items-center gap-3 p-3 text-start">
        <span className={`min-w-0 flex-1 break-words font-semibold ${genreClass(eleve.genre)}`}>{eleve.prenom} {eleve.nom}</span>
        <span className="text-sm tabular-nums text-muted">{note20(moy)}</span>
        <span className={`rounded-md px-1.5 text-xs ${rempli ? 'bg-success-soft text-success' : 'bg-surface-2 text-muted'}`}>{rempli ? 'Rempli' : 'À remplir'}</span>
        <ChevronDown aria-hidden size={18} className={`text-muted transition-transform ${ouvert ? 'rotate-180' : ''}`} />
      </button>
      {ouvert && (
        <div className="space-y-3 border-t border-line p-3">
          {matieres.length === 0 && <p className="text-sm text-muted">Aucune note ce trimestre : seule l’appréciation générale figurera sur le bulletin.</p>}
          {lignes.map((l) => (
            <label key={l.matiere} className="block text-sm">
              <span className="mb-1 flex justify-between gap-2 font-semibold"><span>{l.matiere}</span><span className="font-normal text-muted">{note20(l.moyenne, l.abs)} · {l.nb} note(s)</span></span>
              <textarea rows={2} maxLength={300} value={app[l.matiere] ?? ''} disabled={lectureSeule}
                onChange={(ev) => setApp({ ...app, [l.matiere]: ev.target.value })} placeholder="Appréciation (facultatif)"
                className="w-full rounded-xl bg-surface-2 p-2 ring-1 ring-line" />
            </label>
          ))}
          <label className="block text-sm">
            <span className="mb-1 block font-semibold">Appréciation générale</span>
            <textarea rows={3} maxLength={1500} value={gen} disabled={lectureSeule} onChange={(ev) => setGen(ev.target.value)}
              className="w-full rounded-xl bg-surface-2 p-2 ring-1 ring-line" />
          </label>
          <div className="grid grid-cols-2 gap-2">
            <Button variant="secondary" onClick={onPrint}><Printer aria-hidden size={16} />Imprimer</Button>
            <Button disabled={!modifie || envoi || lectureSeule} onClick={async () => {
              setEnvoi(true)
              const propre = Object.fromEntries(Object.entries(app).map(([k, v]) => [k, v.trim()]).filter(([, v]) => v))
              try { await onSave({ student_id: eleve.id, class_id: classId, periode, appreciations: propre, appreciation_generale: gen.trim() || null }) }
              finally { setEnvoi(false) }
            }}><Save aria-hidden size={16} />Enregistrer</Button>
          </div>
        </div>
      )}
    </li>
  )
}
