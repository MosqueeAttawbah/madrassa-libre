import { zodResolver } from '@hookform/resolvers/zod'
import { useEffect, useRef } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { formatCents, parseAmountToCents, todayIso } from '../../lib/format'
import { t } from '../../lib/i18n'
import { paymentSchema, type PaymentForm as Values } from '../../lib/schemas'
import type { FamilyBalance, ModePaiement, PaymentInput, StudentLite } from '../../lib/types'
import { Button } from '../ui/Button'
import { SelectField, TextField } from '../ui/Field'
import { FamilyPicker } from './FamilyPicker'
import { encaisseurReconnu, useEncaisseurs } from '../../lib/encaisseurs'

const MODES: ModePaiement[] = ['ESPECES', 'CHEQUE', 'VIREMENT', 'CB']
/** « Virement mensuel » : enregistre un virement permanent ; chaque mois depuis le 1er virement est ensuite à valider. */
export interface VirementMensuelInput { family_id: string; montant_cents: number; date_debut: string }

/** Saisie d'un versement. Raccourcis : / recherche · Alt+M montant · Ctrl+Entrée valider. */
export function PaymentForm({ families, students, annee, defaultReceiver, initialFamilyId, disabled, onSubmit, onVirementMensuel }: {
  families: FamilyBalance[]
  students: StudentLite[]
  annee: string
  defaultReceiver: string
  initialFamilyId?: string
  disabled?: boolean
  /** Renvoie true si l'encaissement a réussi (le formulaire est alors vidé). */
  onSubmit: (input: PaymentInput) => Promise<boolean>
  onVirementMensuel?: (input: VirementMensuelInput) => Promise<boolean>
}) {
  const encaisseurs = useEncaisseurs()
  const recuParDefaut = encaisseurReconnu(defaultReceiver, encaisseurs) ?? (encaisseurs.length ? '' : defaultReceiver)
  const { register, control, handleSubmit, watch, setValue, reset, setFocus, formState: { errors, isSubmitting } } = useForm<Values>({
    resolver: zodResolver(paymentSchema),
    defaultValues: { family_id: initialFamilyId ?? '', montant: '', date: todayIso(), mode_paiement: 'ESPECES',
      encaisse_par_nom: recuParDefaut, reference: '', note: '' },
  })
  const formRef = useRef<HTMLFormElement>(null)
  const searchRef = useRef<HTMLInputElement>(null)
  const familyId = watch('family_id')
  const mode = watch('mode_paiement')
  const famille = families.find((f) => f.family_id === familyId)

  useEffect(() => { if (familyId) setTimeout(() => setFocus('montant'), 0) }, [familyId, setFocus])
  // Liste des encaisseurs chargée après le premier affichage : valeur par défaut recalculée
  useEffect(() => { setValue('encaisse_par_nom', recuParDefaut) }, [recuParDefaut, setValue])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const inField = (e.target as HTMLElement).closest('input, textarea, select')
      if ((e.key === '/' && !inField) || (e.ctrlKey && e.key.toLowerCase() === 'k')) {
        e.preventDefault()
        if (familyId) setValue('family_id', '')
        setTimeout(() => searchRef.current?.focus(), 0)
      } else if (e.altKey && e.key.toLowerCase() === 'm') { e.preventDefault(); setFocus('montant') }
      else if (e.ctrlKey && e.key === 'Enter') { e.preventDefault(); formRef.current?.requestSubmit() }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [familyId, setValue, setFocus])

  const mensuel = mode === 'VIREMENT_MENSUEL'
  const submit = handleSubmit(async (v) => {
    if (v.mode_paiement === 'VIREMENT_MENSUEL') {
      const ok = await onVirementMensuel?.({ family_id: v.family_id, montant_cents: parseAmountToCents(v.montant), date_debut: v.date })
      if (ok) reset({ ...v, family_id: '', montant: '', reference: '', note: '', mode_paiement: 'ESPECES' })
      return
    }
    const date = v.date === todayIso() ? new Date() : new Date(`${v.date}T12:00:00`)
    const ok = await onSubmit({
      family_id: v.family_id, annee_scolaire: annee, date_paiement: date.toISOString(),
      montant_cents: parseAmountToCents(v.montant), mode_paiement: v.mode_paiement as ModePaiement,
      numero_cheque: v.reference || null, encaisse_par_nom: v.encaisse_par_nom, commentaire: v.note || null,
    })
    if (!ok) return
    reset({ ...v, family_id: '', montant: '', reference: '', note: '' })
    setTimeout(() => searchRef.current?.focus(), 0)
  })

  return (
    <form ref={formRef} onSubmit={submit} noValidate className="space-y-4">
      <div className="space-y-1">
        <span className="block text-sm font-medium">{t('payments.family')}</span>
        <Controller control={control} name="family_id" render={({ field }) => (
          <FamilyPicker ref={searchRef} families={families} students={students} value={field.value} onChange={field.onChange}
            error={errors.family_id?.message} />
        )} />
      </div>

      <div>
        <TextField label={t('payments.amount')} inputMode="decimal" placeholder="0,00" autoComplete="off"
          className="text-2xl font-bold tabular-nums" error={errors.montant?.message} {...register('montant')} />
        {famille && famille.solde_cents > 0 && (
          <button type="button" className="mt-1 min-h-9 text-sm font-medium text-primary underline-offset-2 hover:underline"
            onClick={() => setValue('montant', (famille.solde_cents / 100).toFixed(2).replace('.', ','), { shouldValidate: true })}>
            {t('payments.settle', { amount: formatCents(famille.solde_cents) })}
          </button>
        )}
      </div>

      <div className="grid grid-cols-2 gap-3">
        <TextField label={mensuel ? 'Date du 1er virement' : t('payments.date')} type="date" max={mensuel ? undefined : todayIso()}
          error={errors.date?.message} {...register('date')} />
        <SelectField label={t('payments.method')} {...register('mode_paiement')}>
          {MODES.map((m) => <option key={m} value={m}>{t(`payments.methods.${m}`)}</option>)}
          {onVirementMensuel && <option value="VIREMENT_MENSUEL">Virement mensuel</option>}
        </SelectField>
      </div>
      {mensuel && (
        <p className="rounded-xl bg-info-soft p-3 text-sm text-info">
          Montant <b>par mois</b>. Le virement est attendu chaque mois à cette date : les mois déjà passés (et les suivants) apparaîtront
          dans « Validation » pour confirmer qu’ils sont bien arrivés avant d’être enregistrés.
        </p>
      )}
      {encaisseurs.length ? (
        <SelectField label={t('payments.receivedBy')} error={errors.encaisse_par_nom?.message} {...register('encaisse_par_nom')}>
          <option value="">Choisir qui a reçu le paiement…</option>
          {encaisseurs.map((n) => <option key={n} value={n}>{n}</option>)}
        </SelectField>
      ) : <TextField label={t('payments.receivedBy')} error={errors.encaisse_par_nom?.message} {...register('encaisse_par_nom')} />}
      <div className="grid grid-cols-2 gap-3">
        <TextField label={t('payments.reference')} placeholder={mode === 'CHEQUE' ? 'N° de chèque' : ''} {...register('reference')} />
        <TextField label={t('payments.note')} {...register('note')} />
      </div>

      <Button type="submit" size="lg" block disabled={isSubmitting || disabled}>
        {disabled ? t('common.readOnly') : mensuel ? 'Enregistrer le virement mensuel' : t('payments.submit')}
        <kbd className="hidden rounded bg-white/20 px-1.5 text-xs font-normal lg:inline">Ctrl+Entrée</kbd>
      </Button>
      <p className="hidden text-center text-xs text-muted lg:block">{t('payments.shortcuts')}</p>
    </form>
  )
}
