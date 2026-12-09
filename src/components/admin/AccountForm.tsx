import { zodResolver } from '@hookform/resolvers/zod'
import { RefreshCw } from 'lucide-react'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { t } from '../../lib/i18n'
import { motDePasseProvisoire } from '../../lib/identifiant'
import { accountSchema, type AccountForm as Values } from '../../lib/schemas'
import type { AccountInput, Classe, EnfantFiche, FamilleLite, FamilyInput } from '../../lib/types'
import { Button } from '../ui/Button'
import { SelectField, TextField } from '../ui/Field'
import { FamilyForm } from './FamilyForm'

/**
 * Création d'un compte.
 * - Équipe (professeur, secrétariat, admin) : e-mail + mot de passe provisoire.
 * - Famille : fiche famille complète ; le compte (identifiant + mot de passe) est généré automatiquement à l'enregistrement.
 */
export function AccountForm({ families, classes = [], onSubmit, onCreateFamily }: {
  families: FamilleLite[]
  classes?: Classe[]
  onSubmit: (input: AccountInput) => Promise<void>
  onCreateFamily: (input: FamilyInput, enfants: EnfantFiche[]) => Promise<void>
}) {
  const [erreur, setErreur] = useState<string | null>(null)
  const { register, handleSubmit, watch, setValue, formState: { errors, isSubmitting } } = useForm<Values>({
    resolver: zodResolver(accountSchema),
    defaultValues: { role: 'professeur', family_id: '', prenom: '', nom: '', identifiant: '', telephone: '', password: motDePasseProvisoire() },
  })
  const role = watch('role')

  const submit = handleSubmit(async (v) => {
    setErreur(null)
    try {
      await onSubmit({ identifiant: v.identifiant, password: v.password, role: v.role, nom: v.nom.toUpperCase(), prenom: v.prenom || null,
        telephone: v.telephone || null, family_id: null })
    } catch (e) { setErreur((e as Error).message) }
  })

  const choixRole = (
    <SelectField label={t('admin.forms.role')} {...register('role')}>
      <option value="professeur">{t('roles.professeur')}</option>
      <option value="famille">{t('roles.famille')}</option>
      <option value="secretariat">{t('roles.secretariat')}</option>
      <option value="admin">{t('roles.admin')}</option>
    </SelectField>
  )

  if (role === 'famille') {
    return (
      <div className="space-y-4">
        {choixRole}
        <p className="rounded-2xl bg-surface-2 p-3 text-sm">{t('admin.accounts.familyAuto')}</p>
        <FamilyForm existing={families} classes={classes} onSubmit={onCreateFamily} submitLabel={t('admin.accounts.createFamily')} />
      </div>
    )
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      {choixRole}
      <div className="grid grid-cols-2 gap-3">
        <TextField label={t('admin.forms.firstName')} {...register('prenom')} />
        <TextField label={t('admin.forms.lastName')} error={errors.nom?.message} {...register('nom')} />
      </div>
      <TextField label={t('admin.forms.email')} autoComplete="off" error={errors.identifiant?.message} {...register('identifiant')} />
      <TextField label={t('admin.forms.phone')} type="tel" inputMode="tel" {...register('telephone')} />
      <div className="flex items-end gap-2">
        <div className="flex-1"><TextField label={t('admin.forms.tempPassword')} className="font-mono" error={errors.password?.message} {...register('password')} /></div>
        <Button variant="secondary" aria-label={t('admin.forms.regenerate')} onClick={() => setValue('password', motDePasseProvisoire())}>
          <RefreshCw aria-hidden size={18} />
        </Button>
      </div>
      {erreur && <p role="alert" className="text-sm text-danger">{erreur}</p>}
      <Button type="submit" size="lg" block disabled={isSubmitting}>{t('admin.accounts.create')}</Button>
    </form>
  )
}
