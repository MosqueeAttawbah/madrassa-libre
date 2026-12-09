import { CircleAlert, Send } from 'lucide-react'
import { useState } from 'react'
import { t } from '../../lib/i18n'
import type { ChangeRequestInput, LienParente, RespField, RosterEntry } from '../../lib/types'
import { BottomSheet } from '../ui/BottomSheet'
import { Button } from '../ui/Button'
import { TextField } from '../ui/Field'
import { Segmented } from '../ui/Segmented'

/** Aucun numéro joignable pour les parents (fiche famille absente, ou sans téléphone). */
export const sansNumero = (e: RosterEntry) => !e.family || (!e.family.resp1_tel?.trim() && !e.family.resp2_tel?.trim())

/** Pastille « ! » : un appui ouvre l'explication et le formulaire d'ajout du numéro. */
export function MissingPhoneBadge({ onClick, size = 'md' }: { onClick: () => void; size?: 'sm' | 'md' }) {
  return (
    <button type="button" onClick={(e) => { e.stopPropagation(); onClick() }} aria-label={t('missingPhone.badge')} title={t('missingPhone.badge')}
      className={`pressable grid shrink-0 place-items-center rounded-full bg-danger text-white ${size === 'sm' ? 'h-6 w-6' : 'h-8 w-8'}`}>
      <CircleAlert aria-hidden size={size === 'sm' ? 16 : 20} strokeWidth={2.6} />
    </button>
  )
}

const telValide = (v: string) => v.replace(/\D/g, '').length >= 9
const LIENS: LienParente[] = ['PERE', 'MERE', 'TUTEUR', 'AUTRE']
interface Bloc { lien: LienParente; prenom: string; tel: string }

/**
 * Explique pourquoi le numéro est indispensable et permet au professeur de proposer celui du papa et/ou de la maman.
 * La proposition est validée par le directeur (ou un adjoint) avant d'être enregistrée.
 */
export function MissingPhoneSheet({ student, open, onOpenChange, onSubmit }: {
  student: RosterEntry | null
  open: boolean
  onOpenChange: (o: boolean) => void
  onSubmit: (input: ChangeRequestInput) => Promise<void>
}) {
  const vide = (): Bloc[] => [{ lien: 'PERE', prenom: '', tel: '' }, { lien: 'MERE', prenom: '', tel: '' }]
  const [blocs, setBlocs] = useState<Bloc[]>(vide)
  const [erreur, setErreur] = useState<string | null>(null)
  const [envoi, setEnvoi] = useState(false)
  const f = student?.family ?? null

  const fermer = (o: boolean) => { if (!o) { setBlocs(vide()); setErreur(null) } onOpenChange(o) }
  const maj = (i: number, patch: Partial<Bloc>) => setBlocs((b) => b.map((x, j) => (j === i ? { ...x, ...patch } : x)))
  // Prénom déjà connu pour ce lien (le responsable existe sur la fiche, seul le numéro manque)
  const prenomConnu = (lien: LienParente) => f ? (f.resp1_lien === lien ? f.resp1_prenom : f.resp2_lien === lien ? f.resp2_prenom : null) : null

  async function envoyer() {
    if (!student) return
    const remplis = blocs.filter((b) => b.tel.trim())
    if (!remplis.length) return setErreur(t('missingPhone.oneRequired'))
    if (remplis.some((b) => !telValide(b.tel))) return setErreur('Numéro de téléphone invalide')
    if (remplis.length === 2 && remplis[0]!.lien === remplis[1]!.lien && remplis[0]!.lien !== 'AUTRE' && remplis[0]!.lien !== 'TUTEUR') {
      return setErreur(t('missingPhone.sameRelation'))
    }
    setErreur(null)
    const motif = 'Numéro obtenu par le professeur (aucun numéro sur la fiche).'
    let input: ChangeRequestInput
    if (f) {
      // Chaque numéro va au responsable de même lien ; sinon à la place libre (responsable 2 d'abord)
      const changes: Partial<Record<RespField, string>> = {}
      const pris = new Set<'resp1' | 'resp2'>()
      for (const b of remplis) {
        let slot: 'resp1' | 'resp2' | null = f.resp1_lien === b.lien && !pris.has('resp1') ? 'resp1' : f.resp2_lien === b.lien && !pris.has('resp2') ? 'resp2' : null
        if (!slot) slot = !pris.has('resp2') && !f.resp2_tel?.trim() ? 'resp2' : !pris.has('resp1') && !f.resp1_tel?.trim() ? 'resp1' : !pris.has('resp2') ? 'resp2' : 'resp1'
        pris.add(slot)
        changes[`${slot}_tel`] = b.tel.trim()
        if (f[`${slot}_lien`] !== b.lien) changes[`${slot}_lien`] = b.lien
        if (b.prenom.trim()) changes[`${slot}_prenom`] = b.prenom.trim()
      }
      input = { kind: 'phones', family_id: f.id, student_id: student.id, motif, changes }
    } else {
      const [r1, r2] = remplis
      input = { kind: 'phones', family_id: null, student_id: student.id, motif, changes: {},
        famille: { resp1_prenom: r1!.prenom.trim(), resp1_lien: r1!.lien, resp1_tel: r1!.tel.trim(),
          resp2_prenom: r2?.prenom.trim() ?? '', resp2_lien: r2?.lien ?? '', resp2_tel: r2?.tel.trim() ?? '' } }
    }
    setEnvoi(true)
    try { await onSubmit(input); fermer(false) } catch (e) { setErreur((e as Error).message) } finally { setEnvoi(false) }
  }

  return (
    <BottomSheet open={open} onOpenChange={fermer} title={t('missingPhone.title')}
      description={student ? `${student.prenom} ${student.nom}${f ? ` · famille ${f.nom_famille}` : ''}` : undefined}>
      {student && (
        <div className="space-y-4">
          <div role="alert" className="flex gap-3 rounded-2xl bg-danger-soft p-3 text-sm">
            <CircleAlert aria-hidden size={22} className="mt-0.5 shrink-0 text-danger" />
            <div className="space-y-1.5">
              <p className="font-semibold">{t('missingPhone.body', { eleve: student.prenom })}</p>
              {!f && <p>{t('missingPhone.noFamily', { eleve: student.prenom })}</p>}
              <p>{t('missingPhone.ask')}</p>
            </div>
          </div>
          {blocs.map((b, i) => {
            const connu = prenomConnu(b.lien)
            return (
              <fieldset key={i} className="space-y-2 rounded-2xl bg-surface-2 p-3">
                <legend className="sr-only">{t(`relations.${b.lien}`)}</legend>
                <Segmented label={t('editFiche.relation')} value={b.lien} onChange={(lien) => maj(i, { lien })} className="w-full"
                  options={LIENS.map((l) => ({ value: l, label: t(`relations.${l}`) }))} />
                <div className="grid grid-cols-2 gap-2">
                  {connu
                    ? <p className="self-center text-sm font-semibold">{connu}</p>
                    : <TextField label={t('missingPhone.firstName')} value={b.prenom} onChange={(e) => maj(i, { prenom: e.target.value })} autoComplete="off" />}
                  <TextField label={t('missingPhone.phone')} type="tel" inputMode="tel" value={b.tel} onChange={(e) => maj(i, { tel: e.target.value })} autoComplete="off" />
                </div>
              </fieldset>
            )
          })}
          {erreur && <p role="alert" className="text-sm text-danger">{erreur}</p>}
          <Button size="lg" block disabled={envoi} onClick={() => void envoyer()}><Send aria-hidden size={18} />{t('missingPhone.send')}</Button>
        </div>
      )}
    </BottomSheet>
  )
}
