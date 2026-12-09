import { Printer } from 'lucide-react'
import { sansCotisation } from '../../lib/exemption'
import { useLayoutEffect, useRef, useState } from 'react'
import { useParams } from 'react-router-dom'
import { TopBar } from '../../components/shell/TopBar'
import { useToast } from '../../components/ui/Toast'
import { Button } from '../../components/ui/Button'
import { Skeleton } from '../../components/ui/States'
import { formatCents, formatDate } from '../../lib/format'
import { t } from '../../lib/i18n'
import { useFamily, useFamilyBalances, useFamilyStudents, usePayments, useVirements } from '../../lib/hooks/finance'
import { TamponPaye } from '../../components/shared/TamponPaye'
import { useStudentsAdmin } from '../../lib/hooks/management'
import { useParametres } from '../../lib/hooks/session'
import { useAllClasses } from '../../lib/hooks/teacher'
import { imprimer } from '../../lib/native/print'
import type { Family, LienParente, VirementPermanent } from '../../lib/types'

const LIGNES_ENFANTS = 6
const LIGNES_PAIEMENTS = 5
const pointilles = '……………………………………………………'
const reel = (email: string | null) => (email && !email.endsWith('.invalid') ? email : '')

/** « 2026-2027 » → « Rentrée scolaire 1448 (2026/2027) » (comme le modèle Word de l'association). */
function titreAnnee(annee: string) {
  const debut = Number(annee.slice(0, 4))
  return `Rentrée scolaire ${1448 + (debut - 2026)} (${annee.replace('-', '/')})`
}

function contact(f: Family, lien: LienParente) {
  if (f.resp1_lien === lien && f.resp1_tel) return f.resp1_tel
  if (f.resp2_lien === lien && f.resp2_tel) return f.resp2_tel
  return ''
}

/**
 * Fiche d'inscription de la famille, reproduisant le modèle « Fiche d'inscription vierge.docx »,
 * préremplie avec la fiche, les enfants et les paiements. Impression / PDF depuis le navigateur.
 */
export default function FichePage() {
  const { familyId = '' } = useParams()
  const { data: p } = useParametres()
  const family = useFamily(familyId)
  const enfants = useFamilyStudents(familyId)
  const paiements = usePayments(familyId)
  const balances = useFamilyBalances()
  const virements = useVirements(familyId)
  const f = family.data
  const toast = useToast()
  const eleves = useStudentsAdmin()
  const classes = useAllClasses()
  const exemptee = (id: string) => sansCotisation(eleves.data?.find((x) => x.id === id)?.class_ids ?? [], classes.data)
  // À l'écran, la page A4 est réduite pour tenir dans la largeur (téléphone) ; à l'impression, taille réelle
  const cadre = useRef<HTMLDivElement>(null)
  const page = useRef<HTMLElement>(null)
  const [echelle, setEchelle] = useState(1)
  const [hauteur, setHauteur] = useState<number | undefined>()
  useLayoutEffect(() => {
    const maj = () => {
      if (!cadre.current || !page.current) return
      const e = Math.min(1, cadre.current.clientWidth / page.current.offsetWidth)
      setEchelle(e); setHauteur(page.current.offsetHeight * e)
    }
    maj()
    const ro = new ResizeObserver(maj)
    if (cadre.current) ro.observe(cadre.current)
    if (page.current) ro.observe(page.current)
    return () => ro.disconnect()
  })
  const solde = balances.data?.find((b) => b.family_id === familyId)

  const responsables = f ? [`${f.resp1_prenom} ${f.resp1_nom}`, f.resp2_prenom || f.resp2_nom ? `${f.resp2_prenom ?? ''} ${f.resp2_nom ?? ''}`.trim() : null]
    .filter(Boolean).join(' et ') : ''
  // 3e ligne de contact : le domicile, sinon un autre responsable (frère, grand-mère… : lien « Autre » précisé)
  const autre = f ? ([1, 2] as const).map((n) => ({ lien: f[`resp${n}_lien`], precision: f[`resp${n}_lien_precision`], tel: f[`resp${n}_tel`] }))
    .find((r) => r.lien && r.lien !== 'PERE' && r.lien !== 'MERE' && r.tel) : undefined
  const domicile = f?.tel_domicile || autre?.tel || (f && ![f.resp1_lien, f.resp2_lien].some((l) => l === 'PERE' || l === 'MERE') ? f.resp1_tel ?? '' : '')
  const libelle3 = f?.tel_domicile || !autre ? 'Domicile' : autre.lien === 'AUTRE' && autre.precision ? autre.precision : t(`relations.${autre.lien!}`)
  const adresse = (f?.adresse_postale ?? '').split(/,\s*|\s(?=\d{5}\s)/).filter(Boolean)
  const actifs = (enfants.data ?? []).filter((e) => e.statut === 'ACTIF')
  // Les élèves non soumis à cotisation restent visibles à l'écran (grisés) mais ne sont jamais imprimés sur la fiche papier
  const liste = actifs.filter((e) => !exemptee(e.id))
  const exemptes = actifs.filter((e) => exemptee(e.id))
  const solde0 = !!solde && solde.total_du_cents > 0 && solde.solde_cents <= 0
  const virement = (virements.data ?? []).find((v) => v.actif)
  const moisRecus = new Map((paiements.data ?? []).filter((x) => !x.annule && x.mode_paiement === 'VIREMENT')
    .map((x) => [x.date_paiement.slice(0, 7), x.date_paiement]))
  let cumul = 0
  const lignesPaiement = (paiements.data ?? []).filter((x) => !x.annule)
    .sort((a, b) => a.date_paiement.localeCompare(b.date_paiement))
    .map((x) => { cumul += x.montant_cents; return { ...x, reste: (solde?.total_du_cents ?? 0) - cumul } })
    .slice(-LIGNES_PAIEMENTS)

  const cell = 'border border-black px-1.5 py-0.5 align-top'
  const bandeau = 'border border-black bg-black px-1.5 py-0.5 text-center font-bold text-white'

  return (
    <>
      <TopBar title={t('fiche.title')} back={`/families/${familyId}`} subtitle={f ? `Famille ${f.nom_famille}` : undefined}
        actions={<Button size="sm" onClick={() => imprimer(`Fiche ${f?.nom_famille ?? ''}`.trim()).catch((e: Error) => toast.show(e.message, { tone: 'error' }))} className="me-1"><Printer aria-hidden size={16} />{t('fiche.print')}</Button>} />
      <p className="mx-auto mb-3 max-w-[210mm] px-4 text-sm text-muted lg:mx-0 lg:px-8">{t('fiche.hint')}</p>
      <div ref={cadre} className="fiche-cadre mx-2 mb-8 overflow-hidden lg:mx-8" style={{ height: hauteur }}>
        {!f || !p ? <Skeleton className="mx-auto h-[297mm] w-[210mm]" /> : (
          <article ref={page} className="fiche-a4 relative flex min-h-[297mm] w-[210mm] flex-col bg-white p-[10mm] text-[11pt] leading-snug text-black shadow-lg lg:mx-0"
            style={{ fontFamily: 'Calibri, Carlito, Arial, sans-serif', colorScheme: 'light', transform: `scale(${echelle})`, transformOrigin: 'top left' }}>
            <header className="mb-3 flex items-center justify-between gap-4">
              {p.logo_url ? <img src={p.logo_url} alt={p.nom_etablissement} className="h-[22mm] w-auto" /> : <span className="text-[16pt] font-bold">{p.nom_etablissement}</span>}
              <h1 className="text-[20pt] font-bold text-[#21a04a]">{titreAnnee(p.annee_courante)}</h1>
            </header>

            <table className="w-full border-collapse text-[10.5pt]">
              <tbody>
                <tr><td colSpan={4} className={`${cell} py-2 text-[16pt] font-bold`}>RESPONSABLE : {responsables || pointilles}</td></tr>
                <tr>
                  <td colSpan={2} className={bandeau}>Enfant(s) scolarisé(s)</td>
                  <td className={bandeau}>Date de naissance</td>
                  <td className={`${bandeau} w-[28mm] text-[8.5pt]`}>1<sup>ère</sup> inscription</td>
                </tr>
                {Array.from({ length: Math.max(LIGNES_ENFANTS, liste.length) }, (_, i) => liste[i]).map((e, i) => (
                  <tr key={e?.id ?? `vide-${i}`}>
                    <td colSpan={2} className={cell}>{e ? <>{e.prenom} {e.nom}</> : pointilles}</td>
                    <td className={cell}>{e?.date_naissance ? formatDate(e.date_naissance) : pointilles}</td>
                    <td className={`${cell} text-center text-[8.5pt] font-bold`}>☐ OUI / ☐ NON</td>
                  </tr>
                ))}
                {exemptes.map((e) => (
                  <tr key={e.id} className="print:hidden">
                    <td colSpan={2} className={`${cell} bg-[#e5e5e5] text-[#555]`}>{e.prenom} {e.nom}<span className="ms-1 text-[8.5pt] italic">(non soumis à cotisation — non imprimé)</span></td>
                    <td className={`${cell} bg-[#e5e5e5] text-[#555]`}>{e.date_naissance ? formatDate(e.date_naissance) : ''}</td>
                    <td className={`${cell} bg-[#e5e5e5]`} />
                  </tr>
                ))}
                <tr>
                  <td colSpan={2} className={bandeau}>Adresse</td>
                  <td colSpan={2} className={bandeau}>☎ Contact ☎</td>
                </tr>
                {['Père', 'Mère', libelle3].map((libelle, i) => (
                  <tr key={libelle}>
                    <td colSpan={2} className={cell}>{adresse[i] ?? (i === 0 && !adresse.length ? pointilles : '')}</td>
                    <td className={`${cell} w-[24mm]`}>{libelle}</td>
                    <td className={cell}>{(libelle === 'Père' ? contact(f, 'PERE') : libelle === 'Mère' ? contact(f, 'MERE') : domicile) || pointilles}</td>
                  </tr>
                ))}
                <tr>
                  <td colSpan={2} className={bandeau}>Observations <span className="italic font-normal">(allergie, handicap…)</span></td>
                  <td colSpan={2} className={bandeau}>Numéro de sécurité sociale (de l’enfant)</td>
                </tr>
                <tr>
                  <td colSpan={2} rowSpan={2} className={`${cell} align-top text-[9.5pt]`}>
                    {liste.filter((e) => e.infos_importantes).map((e) => <div key={e.id}><b>{e.prenom}</b> : {e.infos_importantes}</div>)}
                  </td>
                  <td colSpan={2} className={`${cell} h-7`}>{pointilles}</td>
                </tr>
                <tr><td colSpan={2} className={`${cell} h-7`}>{pointilles}</td></tr>
                <tr>
                  <td colSpan={2} rowSpan={2} className={cell} />
                  <td colSpan={2} className={`${bandeau} text-start`}>Signature</td>
                </tr>
                <tr><td colSpan={2} className={`${cell} h-16`} /></tr>
                <tr>
                  <td colSpan={2} className="border border-black bg-[#ff0000] px-1.5 py-0.5 text-center font-bold text-black">@ ADRESSE E-MAIL @</td>
                  <td colSpan={2} className={`${cell} ${f.email_secondaire ? 'text-[9pt]' : ''}`}>{[reel(f.email_principal), reel(f.email_secondaire ?? null)].filter(Boolean).join(' / ') || pointilles}</td>
                </tr>
              </tbody>
            </table>

            <table className="mx-auto mt-6 w-[85%] border-collapse bg-[#ebf1de] text-[9.5pt]" style={{ fontFamily: '"Times New Roman", serif' }}>
              <tbody>
                <tr><td colSpan={4} className="border border-[#9bbb59] bg-[#c3d69b] px-2 py-0.5 text-center font-bold">⚠ --- CADRE RÉSERVÉ AU RESPONSABLE DE L’ACMV --- ⚠</td></tr>
                <tr className="text-center font-bold">
                  <td className="border border-[#9bbb59] px-1">Date</td>
                  <td className="border border-[#9bbb59] px-1">Payé <span className="text-[7.5pt] font-normal italic">(chèque, virement, espèce, Helloasso)</span></td>
                  <td className="border border-[#9bbb59] px-1 italic">Reste à payer</td>
                  <td className="border border-[#9bbb59] px-1">Nom du responsable</td>
                </tr>
                {Array.from({ length: LIGNES_PAIEMENTS }, (_, i) => lignesPaiement[i]).map((x, i) => (
                  <tr key={x?.id ?? `p-${i}`} className="h-6">
                    <td className="border border-[#9bbb59] px-1">{x ? formatDate(x.date_paiement) : ''}</td>
                    <td className="border border-[#9bbb59] px-1 font-bold">{x ? `${formatCents(x.montant_cents)} · ${t(`payments.methods.${x.mode_paiement}`)}` : '……….€'}</td>
                    <td className="border border-[#9bbb59] px-1 font-bold">{x && solde0 ? formatCents(Math.max(0, x.reste)) : '……….€'}</td>
                    <td className="border border-[#9bbb59] px-1">{x?.encaisse_par_nom ?? ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {solde && (
              <div className="mx-auto mt-2 flex w-[85%] justify-between gap-2 border-2 border-[#21a04a] px-3 py-1.5 text-[11pt]">
                <span>Montant total à régler {p.annee_courante} : <b>{formatCents(solde.total_du_cents)}</b> ({liste.length} enfant{liste.length > 1 ? 's' : ''})</span>
                {solde0 && <><span>Réglé : <b>{formatCents(solde.total_regle_cents)}</b></span><span>Reste : <b>0 €</b></span></>}
              </div>
            )}
            {virement && solde && <BarreVirement v={virement} du={solde.total_du_cents} recus={moisRecus} />}
            {solde0 && <div className="mx-auto mt-3 w-[85%] text-end"><TamponPaye className="me-[6mm] inline-block w-[78mm] -rotate-[7deg]" /></div>}

            <footer className="mt-auto pt-6 text-center text-[10pt]" style={{ fontFamily: '"Times New Roman", serif' }}>
              {p.logo2_url && <img src={p.logo2_url} alt="" className="mx-auto mb-1 h-[16mm] w-auto" />}
              <p>{[p.nom_etablissement, p.nom_association].filter(Boolean).join(' / ')}</p>
              {p.adresse && <p>{p.adresse}</p>}
              {(p.telephone_contact || p.email_contact) && (
                <p className="mt-2 font-bold">{[p.telephone_contact && `☎ ${p.telephone_contact}`, p.email_contact && `✉ ${p.email_contact}`].filter(Boolean).join('   ')}</p>
              )}
            </footer>
          </article>
        )}
      </div>
    </>
  )
}

const MOIS = ['Janv.', 'Févr.', 'Mars', 'Avr.', 'Mai', 'Juin', 'Juil.', 'Août', 'Sept.', 'Oct.', 'Nov.', 'Déc.']
/** Virement automatique : une case par mois, cochée quand le virement est reçu, avec la place pour la date de réception. */
function BarreVirement({ v, du, recus }: { v: VirementPermanent; du: number; recus: Map<string, string> }) {
  const n = Math.min(12, Math.max(1, Math.ceil(du / v.montant_cents)))
  const d0 = new Date(`${v.date_debut.slice(0, 7)}-01T12:00:00`)
  const mois = Array.from({ length: n }, (_, i) => new Date(d0.getFullYear(), d0.getMonth() + i, 1))
  return (
    <div className="mx-auto mt-2 w-[85%] text-[9pt]">
      <p className="mb-1"><b>Virement automatique : {formatCents(v.montant_cents)}/mois, le {v.jour} du mois</b>
        <span className="text-[#444]"> · {n} mensualités · cocher chaque mois reçu et noter la date</span></p>
      <div className="flex overflow-hidden rounded-[2mm] border-[1.5px] border-[#21a04a]">
        {mois.map((m) => {
          const cle = `${m.getFullYear()}-${String(m.getMonth() + 1).padStart(2, '0')}`
          const recu = recus.get(cle)
          return (
            <div key={cle} className="flex-1 border-s border-[#21a04a] text-center first:border-s-0">
              <div className={`py-[0.6mm] text-[8.5pt] font-bold ${recu ? 'bg-[#21a04a] text-white' : ''}`}>{MOIS[m.getMonth()]}</div>
              <div className={`text-[13pt] leading-none ${recu ? 'bg-[#21a04a] text-white' : ''}`}>{recu ? '☑' : '☐'}</div>
              <div className="h-[9mm] border-t border-[#21a04a] pt-[0.4mm] text-[7.5pt]">
                <span className="block text-[6pt] text-[#777]">reçu le</span>{recu ? formatDate(recu).slice(0, 5) : ''}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
