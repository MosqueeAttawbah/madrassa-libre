import { zodResolver } from '@hookform/resolvers/zod'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import type { z } from 'zod'
import { t } from '../../lib/i18n'
import { changeRequestSchema, type ChangeRequestForm } from '../../lib/schemas'
import type { ChangeRequestInput, Classe, LienParente } from '../../lib/types'
import { Button } from '../ui/Button'
import { SelectField, TextAreaField, TextField } from '../ui/Field'
import { Segmented } from '../ui/Segmented'

type Kind = ChangeRequestForm['kind']
type FormIn = z.input<typeof changeRequestSchema>

const DEFAULTS: Record<Kind, FormIn> = {
  remove: { kind: 'remove', motif: '' },
  move: { kind: 'move', motif: '', to_class_id: '' },
  add: { kind: 'add', motif: '', prenom: '', nom: '', date_naissance: '', genre: '', resp_prenom: '', resp_nom: '', resp_lien: '', resp_tel: '' },
}

/** Ajout / retrait / transfert d'élève : crée une demande soumise à validation admin. */
export function ClassChangeRequestForm({ classe, student, autresClasses, onSubmit }: {
  classe: Classe
  student?: { id: string; prenom: string; nom: string }
  autresClasses: Classe[]
  onSubmit: (input: ChangeRequestInput) => Promise<void>
}) {
  const [kind, setKind] = useState<Kind>(student ? 'remove' : 'add')
  const [erreur, setErreur] = useState<string | null>(null)
  const { register, handleSubmit, reset, formState: { errors, isSubmitting } } = useForm<FormIn, unknown, ChangeRequestForm>({
    resolver: zodResolver(changeRequestSchema), defaultValues: DEFAULTS[kind],
  })
  const err = (k: string) => (errors as Record<string, { message?: string } | undefined>)[k]?.message

  const changeKind = (k: Kind) => { setKind(k); reset(DEFAULTS[k]) }

  const submit = handleSubmit(async (v) => {
    setErreur(null)
    const input: ChangeRequestInput =
      v.kind === 'remove' ? { kind: 'remove', class_id: classe.id, student_id: student!.id, motif: v.motif }
      : v.kind === 'move' ? { kind: 'move', class_id: classe.id, to_class_id: v.to_class_id, student_id: student!.id, motif: v.motif }
      : { kind: 'add', class_id: classe.id, motif: v.motif,
          eleve: { prenom: v.prenom, nom: v.nom.toUpperCase(), date_naissance: v.date_naissance || null, genre: v.genre || null },
          responsable: { prenom: v.resp_prenom, nom: v.resp_nom.toUpperCase(), lien: v.resp_lien as LienParente | '', tel: v.resp_tel } }
    try { await onSubmit(input) } catch (e) { setErreur((e as Error).message) }
  })

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      {student && (
        <Segmented label="Type de demande" value={kind} onChange={changeKind} className="w-full"
          options={[{ value: 'remove', label: t('requests.remove') }, { value: 'move', label: t('requests.move') }]} />
      )}

      {kind === 'move' && (
        <SelectField label={t('requests.destination')} error={err('to_class_id')} {...register('to_class_id')}>
          <option value="">—</option>
          {autresClasses.filter((c) => c.id !== classe.id).map((c) => <option key={c.id} value={c.id}>{c.nom_classe}</option>)}
        </SelectField>
      )}

      {kind === 'add' && (
        <div className="grid grid-cols-2 gap-3">
          <TextField label="Prénom" autoComplete="off" error={err('prenom')} {...register('prenom')} />
          <TextField label="Nom" autoComplete="off" error={err('nom')} {...register('nom')} />
          <TextField label="Date de naissance" type="date" {...register('date_naissance')} />
          <SelectField label="Genre" {...register('genre')}>
            <option value="">—</option><option value="F">Fille</option><option value="M">Garçon</option>
          </SelectField>
          <div className="col-span-2 pt-2">
            <div className="text-sm font-semibold">{t('requests.guardianOptional')}</div>
            <p className="text-xs text-muted">{t('requests.guardianHint')}</p>
          </div>
          <TextField label={t('admin.forms.firstName')} error={err('resp_prenom')} {...register('resp_prenom')} />
          <TextField label={t('admin.forms.lastName')} placeholder={t('admin.forms.sameAsChild')} {...register('resp_nom')} />
          <SelectField label={t('admin.forms.relation')} error={err('resp_lien')} {...register('resp_lien')}>
            <option value="">—</option><option value="PERE">Père</option><option value="MERE">Mère</option><option value="TUTEUR">Tuteur</option><option value="AUTRE">Autre</option>
          </SelectField>
          <div>
            <TextField label={t('admin.forms.phone')} type="tel" inputMode="tel" error={err('resp_tel')} {...register('resp_tel')} />
          </div>
        </div>
      )}

      <TextAreaField label={t('requests.reason')} error={err('motif')} {...register('motif')} />
      {erreur && <p role="alert" className="text-sm text-danger">{erreur}</p>}
      <Button type="submit" size="lg" block disabled={isSubmitting}>{t('common.send')}</Button>
    </form>
  )
}
