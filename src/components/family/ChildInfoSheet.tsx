import { useEffect, useState } from 'react'
import { t } from '../../lib/i18n'
import { HealthDataNotice } from '../shared/ImportantInfo'
import type { ChangeRequestInput, Student } from '../../lib/types'
import { BottomSheet } from '../ui/BottomSheet'
import { Button } from '../ui/Button'
import { TextAreaField, TextField } from '../ui/Field'
import { Segmented } from '../ui/Segmented'

type Eleve = Extract<ChangeRequestInput, { kind: 'fiche' }>['eleve']

/**
 * Les parents vérifient la fiche d'un enfant : prénom, nom et date de naissance (correction validée par
 * l'administration) ; informations importantes (allergie…) enregistrées tout de suite.
 */
export function ChildInfoSheet({ child, open, onOpenChange, onSave, disabled }: {
  child: Student | null
  open: boolean
  onOpenChange: (o: boolean) => void
  /** `eleve` = correction à valider (null si rien) ; `infos` = nouveau texte (null si inchangé). */
  onSave: (changes: { eleve: Eleve | null; infos: string | null }) => Promise<void>
  disabled?: boolean
}) {
  const [prenom, setPrenom] = useState('')
  const [nom, setNom] = useState('')
  const [naissance, setNaissance] = useState('')
  const [infos, setInfos] = useState('')
  const [genre, setGenre] = useState<'F' | 'M' | ''>('')
  const [erreur, setErreur] = useState<string | null>(null)
  const [envoi, setEnvoi] = useState(false)

  useEffect(() => {
    if (!open || !child) return
    setPrenom(child.prenom); setNom(child.nom); setNaissance(child.date_naissance ?? ''); setInfos(child.infos_importantes ?? ''); setGenre(child.genre ?? ''); setErreur(null)
  }, [open, child])

  async function enregistrer() {
    if (!child) return
    const p = prenom.trim(); const n = nom.trim().toUpperCase()
    if (!p || !n) return setErreur(t('editFiche.pupilRequired'))
    const eleve: Eleve = {}
    if (p !== child.prenom) eleve.prenom = p
    if (n !== child.nom.toUpperCase()) eleve.nom = n
    if (naissance && naissance !== (child.date_naissance ?? '')) eleve.date_naissance = naissance
    if (genre && genre !== (child.genre ?? '')) eleve.genre = genre
    const infosChange = infos.trim() !== (child.infos_importantes ?? '').trim()
    if (!Object.keys(eleve).length && !infosChange) return setErreur(t('family.noChange'))
    setErreur(null); setEnvoi(true)
    try {
      await onSave({ eleve: Object.keys(eleve).length ? eleve : null, infos: infosChange ? infos.trim() : null })
      onOpenChange(false)
    } catch (e) { setErreur((e as Error).message) } finally { setEnvoi(false) }
  }

  return (
    <BottomSheet open={open} onOpenChange={onOpenChange} title={t('children.edit')}
      description={child ? `${child.prenom} ${child.nom}` : undefined}>
      {child && (
        <div className="space-y-4">
          <fieldset className="space-y-2">
            <legend className="text-sm font-semibold">{t('children.identity')}</legend>
            <p className="text-xs text-muted">{t('children.identityHint')}</p>
            <div className="grid grid-cols-2 gap-2">
              <TextField label={t('editFiche.firstName')} value={prenom} onChange={(e) => setPrenom(e.target.value)} autoComplete="off" />
              <TextField label={t('editFiche.lastName')} value={nom} onChange={(e) => setNom(e.target.value)} autoComplete="off" />
              <div className="col-span-2">
                <TextField label={t('editFiche.birthDate')} type="date" value={naissance} onChange={(e) => setNaissance(e.target.value)} />
              </div>
            </div>
            <Segmented label={t('editFiche.gender')} value={genre} onChange={setGenre} className="w-full"
              options={[{ value: 'F', label: t('editFiche.girl') }, { value: 'M', label: t('editFiche.boy') }, ...(child.genre ? [] : [{ value: '' as const, label: '—' }])]} />
          </fieldset>
          <TextAreaField label={t('infos.label')} hint={t('infos.hint')} placeholder={t('infos.placeholder')}
            value={infos} onChange={(e) => setInfos(e.target.value)} maxLength={500} rows={3} />
          <HealthDataNotice />
          {erreur && <p role="alert" className="text-sm text-danger">{erreur}</p>}
          <Button size="lg" block disabled={envoi || disabled} onClick={() => void enregistrer()}>{t('children.save')}</Button>
        </div>
      )}
    </BottomSheet>
  )
}
