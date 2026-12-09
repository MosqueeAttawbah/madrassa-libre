import { useState } from 'react'
import { t } from '../../lib/i18n'
import { normaliser } from '../../lib/search'
import type { ChangeRequestInput, Classe } from '../../lib/types'
import { Button } from '../ui/Button'
import { SelectField, TextAreaField, TextField } from '../ui/Field'

const AUTRE = '__autre__'

/** « La liste de la 1A correspond en fait à la 2B » : demande soumise au directeur (échange des noms si la 2B existe). */
export function ClassNameForm({ classe, classes, onSubmit }: {
  classe: Classe
  classes: Classe[]
  onSubmit: (input: ChangeRequestInput) => Promise<void>
}) {
  const [cible, setCible] = useState('')
  const [libre, setLibre] = useState('')
  const [motif, setMotif] = useState('')
  const [erreur, setErreur] = useState<string | null>(null)
  const [envoi, setEnvoi] = useState(false)
  const nom = (cible === AUTRE ? libre : cible).trim()
  const existante = classes.find((c) => c.id !== classe.id && normaliser(c.nom_classe) === normaliser(nom))

  async function envoyer() {
    if (!nom || normaliser(nom) === normaliser(classe.nom_classe)) return setErreur('Choisissez la bonne classe.')
    if (motif.trim().length < 3) return setErreur('Motif obligatoire')
    setErreur(null); setEnvoi(true)
    try { await onSubmit({ kind: 'class-name', class_id: classe.id, nom_classe: existante?.nom_classe ?? nom, motif: motif.trim() }) }
    catch (e) { setErreur((e as Error).message) } finally { setEnvoi(false) }
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted">{t('className.intro', { classe: classe.nom_classe })}</p>
      <SelectField label={t('className.target')} value={cible} onChange={(e) => setCible(e.target.value)}>
        <option value="">—</option>
        {classes.filter((c) => c.id !== classe.id).map((c) => <option key={c.id} value={c.nom_classe}>{c.nom_classe}</option>)}
        <option value={AUTRE}>{t('className.other')}</option>
      </SelectField>
      {cible === AUTRE && <TextField label={t('className.newName')} value={libre} maxLength={40} onChange={(e) => setLibre(e.target.value)} />}
      {nom && (
        <p className="rounded-xl bg-info-soft p-3 text-sm">
          {existante ? t('className.swap', { autre: existante.nom_classe }) : t('className.rename', { nom })}
        </p>
      )}
      <TextAreaField label={t('requests.reason')} value={motif} onChange={(e) => setMotif(e.target.value)} />
      {erreur && <p role="alert" className="text-sm text-danger">{erreur}</p>}
      <Button size="lg" block disabled={envoi} onClick={() => void envoyer()}>{t('common.send')}</Button>
    </div>
  )
}
