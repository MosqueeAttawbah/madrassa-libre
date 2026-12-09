import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import type { z } from 'zod'
import { t } from '../../lib/i18n'
import { contactSchema, type ContactForm } from '../../lib/schemas'
import { CONTACT_FIELDS, type ContactField, type Family } from '../../lib/types'
import { Button } from '../ui/Button'
import { SelectField, TextField } from '../ui/Field'

const LABELS: Record<ContactField, { label: string; type: string; mode?: 'tel' | 'email' }> = {
  resp1_lien: { label: 'Lien avec l’enfant', type: 'select' },
  resp1_tel: { label: 'Téléphone', type: 'tel', mode: 'tel' },
  resp2_lien: { label: 'Lien avec l’enfant', type: 'select' },
  resp2_prenom: { label: 'Prénom', type: 'text' },
  resp2_nom: { label: 'Nom', type: 'text' },
  resp2_tel: { label: 'Téléphone', type: 'tel', mode: 'tel' },
  email_principal: { label: 'E-mail', type: 'email', mode: 'email' },
  adresse_postale: { label: 'Adresse postale', type: 'text' },
}
// Chaque responsable est regroupé avec son lien (père, mère, tuteur, autre)
const GROUPES: { titre: (f: Family) => string | null; champs: ContactField[] }[] = [
  { titre: (f) => `Responsable 1 · ${f.resp1_prenom} ${f.resp1_nom}`, champs: ['resp1_lien', 'resp1_tel'] },
  { titre: () => 'Responsable 2', champs: ['resp2_lien', 'resp2_prenom', 'resp2_nom', 'resp2_tel'] },
  { titre: () => null, champs: ['email_principal', 'adresse_postale'] },
]

/** Modification des coordonnées : n'envoie que les champs changés, sous forme de demande à valider. */
export function ContactUpdateForm({ family, disabled, onSubmit }: {
  family: Family
  disabled?: boolean
  onSubmit: (changes: Partial<Record<ContactField, string>>) => Promise<void>
}) {
  const initial = Object.fromEntries(CONTACT_FIELDS.map((k) => [k, family[k] ?? ''])) as z.input<typeof contactSchema>
  const { register, handleSubmit, reset, formState: { errors, isSubmitting, isDirty } } = useForm<z.input<typeof contactSchema>, unknown, ContactForm>({
    resolver: zodResolver(contactSchema), defaultValues: initial,
  })
  const submit = handleSubmit(async (v) => {
    const changes = Object.fromEntries(CONTACT_FIELDS.filter((k) => v[k] !== initial[k]).map((k) => [k, v[k]]))
    await onSubmit(changes)
    reset(v)
  })
  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      {GROUPES.map((g, i) => {
        const titre = g.titre(family)
        return (
          <fieldset key={i} className={titre ? 'space-y-3 rounded-2xl bg-surface-2 p-3' : 'space-y-3'}>
            {titre && <legend className="float-left mb-1 w-full text-sm font-semibold">{titre}</legend>}
            {g.champs.map((k) => LABELS[k].type === 'select' ? (
              <SelectField key={k} label={LABELS[k].label} error={errors[k]?.message} {...register(k)}>
                {k === 'resp2_lien' && <option value="">—</option>}
                {(['PERE', 'MERE', 'TUTEUR', 'AUTRE'] as const).map((l) => <option key={l} value={l}>{t(`relations.${l}`)}</option>)}
              </SelectField>
            ) : (
              <TextField key={k} label={LABELS[k].label} type={LABELS[k].type} inputMode={LABELS[k].mode}
                autoComplete={LABELS[k].mode === 'email' ? 'email' : LABELS[k].mode === 'tel' ? 'tel' : 'off'}
                error={errors[k]?.message} {...register(k)} />
            ))}
          </fieldset>
        )
      })}
      <Button type="submit" size="lg" block disabled={!isDirty || isSubmitting || disabled}>
        {disabled ? t('common.readOnly') : t('common.send')}
      </Button>
    </form>
  )
}
