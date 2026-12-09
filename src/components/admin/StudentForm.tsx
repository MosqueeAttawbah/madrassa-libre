import { zodResolver } from '@hookform/resolvers/zod'
import { useState } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { t } from '../../lib/i18n'
import { HealthDataNotice } from '../shared/ImportantInfo'
import { studentSchema, type StudentForm as Values } from '../../lib/schemas'
import type { Classe, FamilleLite, StudentAdmin, StudentInput } from '../../lib/types'
import { Button } from '../ui/Button'
import { SelectField, TextAreaField, TextField } from '../ui/Field'

/**
 * Création / modification d'un élève : identité, famille, classes de l'année, statut.
 * La cotisation de la famille est recalculée automatiquement par la base (barème selon le nombre d'enfants actifs).
 */
export function StudentForm({ student, familyId, families, classes, onSubmit }: {
  student?: StudentAdmin
  familyId?: string
  families: FamilleLite[]
  classes: Classe[]
  onSubmit: (input: StudentInput, classIds: string[]) => Promise<void>
}) {
  const [erreur, setErreur] = useState<string | null>(null)
  const famille = families.find((f) => f.id === (student?.family_id ?? familyId))
  const { register, control, handleSubmit, watch, formState: { errors, isSubmitting } } = useForm<Values>({
    resolver: zodResolver(studentSchema),
    defaultValues: {
      prenom: student?.prenom ?? '', nom: student?.nom ?? famille?.resp1_nom ?? '', family_id: student?.family_id ?? familyId ?? '',
      date_naissance: student?.date_naissance ?? '', genre: student?.genre ?? '', infos_importantes: student?.infos_importantes ?? '', actif: student ? student.statut === 'ACTIF' : true,
      class_ids: student?.class_ids ?? [],
    },
  })
  const actif = watch('actif')
  const submit = handleSubmit(async (v) => {
    setErreur(null)
    try {
      await onSubmit({
        id: student?.id, family_id: v.family_id || null, nom: v.nom, prenom: v.prenom, date_naissance: v.date_naissance || null,
        genre: v.genre || null, statut: v.actif ? 'ACTIF' : 'ARCHIVE', infos_importantes: v.infos_importantes.trim() || null,
      }, v.actif ? v.class_ids : [])
    } catch (e) { setErreur((e as Error).message) }
  })

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <div className="grid grid-cols-2 gap-3">
        <TextField label={t('admin.forms.firstName')} autoComplete="off" error={errors.prenom?.message} {...register('prenom')} />
        <TextField label={t('admin.forms.lastName')} autoComplete="off" error={errors.nom?.message} {...register('nom')} />
        <TextField label={t('admin.forms.birthDate')} type="date" {...register('date_naissance')} />
        <SelectField label={t('admin.forms.gender')} {...register('genre')}>
          <option value="">—</option><option value="F">{t('admin.forms.girl')}</option><option value="M">{t('admin.forms.boy')}</option>
        </SelectField>
      </div>
      <TextAreaField label={t('infos.label')} placeholder={t('infos.placeholder')} maxLength={500} rows={2}
        error={errors.infos_importantes?.message} {...register('infos_importantes')} />
      <HealthDataNotice />
      {/* Depuis une fiche famille, le choix n'apparaît qu'en modification : il sert à rattacher l'élève à une autre famille. */}
      {(!familyId || student) && (
        <SelectField label={t('payments.family')} error={errors.family_id?.message} {...register('family_id')}
          hint={student?.infos_famille ? `${t('admin.students.teacherInfo')} : ${student.infos_famille}`
            : familyId ? 'Choisir une autre famille pour y rattacher cet élève (cotisations recalculées).' : undefined}>
          <option value="">— {t('admin.students.noFamily')} —</option>
          {families.map((f) => <option key={f.id} value={f.id}>{f.nom_famille} — {f.resp1_prenom}</option>)}
        </SelectField>
      )}

      <Controller control={control} name="class_ids" render={({ field }) => (
        <fieldset disabled={!actif} className="space-y-1 disabled:opacity-50">
          <legend className="mb-1 text-sm font-medium">{t('admin.forms.classes')}</legend>
          <div className="grid grid-cols-2 gap-2">
            {classes.map((c) => {
              const on = field.value.includes(c.id)
              return (
                <label key={c.id} className={`pressable flex min-h-11 cursor-pointer items-center gap-2 rounded-xl px-3 text-sm ring-1 ${on ? 'bg-primary-soft text-primary ring-primary/40' : 'ring-line'}`}>
                  <input type="checkbox" className="h-4 w-4 accent-[var(--c-primary)]" checked={on}
                    onChange={(e) => field.onChange(e.target.checked ? [...field.value, c.id] : field.value.filter((x) => x !== c.id))} />
                  {c.nom_classe}
                </label>
              )
            })}
          </div>
        </fieldset>
      )} />

      <label className="flex min-h-11 items-center justify-between gap-3 rounded-xl bg-surface-2 px-3">
        <span className="text-sm">
          <span className="font-medium">{actif ? t('admin.forms.active') : t('admin.forms.archived')}</span>
          <span className="block text-xs text-muted">{t('admin.forms.feeHint')}</span>
        </span>
        <input type="checkbox" role="switch" className="h-5 w-5 accent-[var(--c-primary)]" {...register('actif')} />
      </label>

      {erreur && <p role="alert" className="text-sm text-danger">{erreur}</p>}
      <Button type="submit" size="lg" block disabled={isSubmitting}>{t('common.save')}</Button>
    </form>
  )
}
