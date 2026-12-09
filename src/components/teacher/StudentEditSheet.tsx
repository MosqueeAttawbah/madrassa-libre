import { Plus, Send, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { t } from '../../lib/i18n'
import { HealthDataNotice } from '../shared/ImportantInfo'
import type { ChangeRequestInput, LienParente, RespField, RosterEntry } from '../../lib/types'
import { BottomSheet } from '../ui/BottomSheet'
import { Button } from '../ui/Button'
import { TextAreaField, TextField } from '../ui/Field'
import { Segmented } from '../ui/Segmented'
import { useToast } from '../ui/Toast'
import { useSetImportantInfo } from '../../lib/hooks/teacher'

type Slot = 'resp1' | 'resp2'
interface Resp { slot: Slot; lien: LienParente; prenom: string; nom: string; tel: string; nouveau: boolean }

const LIENS: LienParente[] = ['PERE', 'MERE', 'TUTEUR', 'AUTRE']
const CHAMPS = ['prenom', 'nom', 'lien', 'tel'] as const

function responsables(e: RosterEntry): Resp[] {
  const f = e.family
  if (!f) return []
  const r: Resp[] = [{ slot: 'resp1', lien: f.resp1_lien, prenom: f.resp1_prenom ?? '', nom: f.resp1_nom ?? '', tel: f.resp1_tel ?? '', nouveau: false }]
  if (f.resp2_prenom || f.resp2_nom || f.resp2_tel) {
    r.push({ slot: 'resp2', lien: f.resp2_lien ?? 'AUTRE', prenom: f.resp2_prenom ?? '', nom: f.resp2_nom ?? '', tel: f.resp2_tel ?? '', nouveau: false })
  }
  return r
}

/**
 * Le professeur corrige la fiche d'un élève : orthographe du prénom / nom, parents ou responsables corrigés,
 * ou ajoutés avec le bouton « + » (père, mère, tuteur, autre). Tout part en une seule demande, validée par
 * le directeur, le secrétariat ou l'administrateur avant d'être enregistrée.
 */
export function StudentEditSheet({ student, open, onOpenChange, onSubmit }: {
  student: RosterEntry | null
  open: boolean
  onOpenChange: (o: boolean) => void
  onSubmit: (input: ChangeRequestInput) => Promise<void>
}) {
  const [prenom, setPrenom] = useState('')
  const [nom, setNom] = useState('')
  const [naissance, setNaissance] = useState('')
  const [genre, setGenre] = useState<'F' | 'M' | ''>('')
  const [resps, setResps] = useState<Resp[]>([])
  const [motif, setMotif] = useState('')
  const [infos, setInfos] = useState('')
  const enregistrerInfos = useSetImportantInfo()
  const toast = useToast()
  const [erreur, setErreur] = useState<string | null>(null)
  const [envoi, setEnvoi] = useState(false)

  useEffect(() => {
    if (!open || !student) return
    setPrenom(student.prenom); setNom(student.nom); setResps(responsables(student)); setMotif(''); setErreur(null)
    setNaissance(student.date_naissance ?? ''); setGenre(student.genre ?? ''); setInfos(student.infos_importantes ?? '')
  }, [open, student])

  const origine = student ? responsables(student) : []
  const maj = (i: number, patch: Partial<Resp>) => setResps((r) => r.map((x, j) => (j === i ? { ...x, ...patch } : x)))

  function ajouter() {
    const pris = resps.map((r) => r.slot)
    const slot: Slot = pris.includes('resp1') ? 'resp2' : 'resp1'
    const liens = resps.map((r) => r.lien)
    const lien: LienParente = !liens.includes('PERE') ? 'PERE' : !liens.includes('MERE') ? 'MERE' : 'TUTEUR'
    setResps((r) => [...r, { slot, lien, prenom: '', nom: '', tel: '', nouveau: true }])
  }

  async function envoyer() {
    if (!student) return
    const p = prenom.trim(); const n = nom.trim().toUpperCase()
    if (!p || !n) return setErreur(t('editFiche.pupilRequired'))
    const eleve: Extract<ChangeRequestInput, { kind: 'fiche' }>['eleve'] = {}
    if (p !== student.prenom) eleve.prenom = p
    if (n !== student.nom.toUpperCase()) eleve.nom = n
    if (naissance && naissance !== (student.date_naissance ?? '')) eleve.date_naissance = naissance
    if (genre && genre !== (student.genre ?? '')) eleve.genre = genre

    const famille: Partial<Record<RespField, string>> = {}
    for (const r of resps) {
      if (r.nouveau && !r.prenom.trim() && !r.nom.trim()) return setErreur(t('editFiche.nameRequired'))
      const avant = origine.find((o) => o.slot === r.slot)
      for (const c of CHAMPS) {
        const v = c === 'nom' ? r[c].trim().toUpperCase() : r[c].trim()
        const a = avant ? (c === 'nom' ? avant[c].trim().toUpperCase() : avant[c].trim()) : ''
        // Un champ vidé n'efface rien : seules les corrections et les ajouts sont transmis
        if (v && v !== a) famille[`${r.slot}_${c}`] = v
      }
    }
    const infosChange = infos.trim() !== (student.infos_importantes ?? '').trim()
    const demande = Object.keys(eleve).length > 0 || Object.keys(famille).length > 0
    if (!demande && !infosChange) return setErreur(t('editFiche.nothing'))

    setErreur(null); setEnvoi(true)
    try {
      // Allergie, traitement… : enregistré tout de suite ; le reste part en validation
      if (infosChange) { await enregistrerInfos(student.id, infos.trim()); if (!demande) toast.show(t('infos.saved')) }
      if (demande) await onSubmit({ kind: 'fiche', student_id: student.id, motif: motif.trim(), eleve, famille: Object.keys(famille).length ? famille : null })
      onOpenChange(false)
    } catch (e) { setErreur((e as Error).message) } finally { setEnvoi(false) }
  }

  return (
    <BottomSheet open={open} onOpenChange={onOpenChange} title={t('editFiche.button')}
      description={student ? `${student.prenom} ${student.nom}` : undefined}>
      {student && (
        <div className="space-y-4">
          <fieldset className="space-y-2">
            <legend className="text-sm font-semibold">{t('editFiche.pupil')}</legend>
            <p className="text-xs text-muted">{t('editFiche.pupilHint')}</p>
            <div className="grid grid-cols-2 gap-2">
              <TextField label={t('editFiche.firstName')} value={prenom} onChange={(e) => setPrenom(e.target.value)} autoComplete="off" />
              <TextField label={t('editFiche.lastName')} value={nom} onChange={(e) => setNom(e.target.value)} autoComplete="off" />
              <div className="col-span-2">
                <TextField label={t('editFiche.birthDate')} type="date" value={naissance} onChange={(e) => setNaissance(e.target.value)} />
              </div>
            </div>
            <Segmented label={t('editFiche.gender')} value={genre} onChange={setGenre} className="w-full"
              options={[{ value: 'F', label: t('editFiche.girl') }, { value: 'M', label: t('editFiche.boy') }, ...(student.genre ? [] : [{ value: '' as const, label: '—' }])]} />
          </fieldset>

          <TextAreaField label={t('infos.label')} hint={t('infos.hint')} placeholder={t('infos.placeholder')}
            value={infos} onChange={(e) => setInfos(e.target.value)} maxLength={500} rows={2} />
          <HealthDataNotice />

          <fieldset className="space-y-2">
            <legend className="text-sm font-semibold">{t('editFiche.parents')}</legend>
            <p className="text-xs text-muted">{t('editFiche.parentsHint')}</p>
            {resps.map((r, i) => (
              <div key={r.slot} className="space-y-2 rounded-2xl bg-surface-2 p-3">
                <div className="flex items-center gap-2">
                  <Segmented label={t('editFiche.relation')} value={r.lien} onChange={(lien) => maj(i, { lien })} className="min-w-0 flex-1"
                    options={LIENS.map((l) => ({ value: l, label: t(`relations.${l}`) }))} />
                  {r.nouveau && (
                    <button type="button" onClick={() => setResps((x) => x.filter((_, j) => j !== i))} aria-label={t('editFiche.remove')}
                      className="pressable grid h-9 w-9 shrink-0 place-items-center rounded-full text-muted hover:text-danger">
                      <X aria-hidden size={18} />
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <TextField label={t('editFiche.firstName')} value={r.prenom} onChange={(e) => maj(i, { prenom: e.target.value })} autoComplete="off" />
                  <TextField label={t('editFiche.lastName')} value={r.nom} onChange={(e) => maj(i, { nom: e.target.value })} autoComplete="off"
                    placeholder={r.nouveau ? student.nom : undefined} />
                  <div className="col-span-2">
                    <TextField label={t('editFiche.phone')} type="tel" inputMode="tel" value={r.tel} onChange={(e) => maj(i, { tel: e.target.value })} autoComplete="off" />
                  </div>
                </div>
              </div>
            ))}
            {resps.length < 2
              ? (
                <Button variant="secondary" block onClick={ajouter}>
                  <Plus aria-hidden size={18} />{t('editFiche.addParent')}
                </Button>
              )
              : <p className="text-xs text-muted">{t('editFiche.maxParents')}</p>}
          </fieldset>

          <TextAreaField label={t('editFiche.reason')} value={motif} onChange={(e) => setMotif(e.target.value)} rows={2} />
          <p className="text-xs text-muted">{t('editFiche.validation')} {t('editFiche.validationInfos')}</p>
          {erreur && <p role="alert" className="text-sm text-danger">{erreur}</p>}
          <Button size="lg" block disabled={envoi} onClick={() => void envoyer()}><Send aria-hidden size={18} />{t('editFiche.send')}</Button>
        </div>
      )}
    </BottomSheet>
  )
}
