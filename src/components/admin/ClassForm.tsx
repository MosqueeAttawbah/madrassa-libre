import { zodResolver } from '@hookform/resolvers/zod'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { t } from '../../lib/i18n'
import { classSchema, type ClassForm as Values } from '../../lib/schemas'
import type { Classe, ClasseInput, ProfileRow } from '../../lib/types'
import { Button } from '../ui/Button'
import { SelectField, TextField } from '../ui/Field'

const JOURS = ['Dimanche', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi']
export const nomJour = (j: number | null) => (j === null ? '—' : JOURS[j] ?? '—')

export function ClassForm({ classe, teachers, onSubmit, onDelete }: {
  classe?: Classe
  teachers: ProfileRow[]
  onSubmit: (input: ClasseInput) => Promise<void>
  onDelete?: () => Promise<void>
}) {
  const [erreur, setErreur] = useState<string | null>(null)
  const [sansCotisation, setSansCotisation] = useState(!!classe?.exempte_cotisation)
  const [complementaire, setComplementaire] = useState(!!classe?.complementaire)
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<Values>({
    resolver: zodResolver(classSchema),
    defaultValues: {
      nom_classe: classe?.nom_classe ?? '', teacher_id: classe?.teacher_id ?? '',
      jour_semaine: classe?.jour_semaine === null || classe?.jour_semaine === undefined ? '' : String(classe.jour_semaine),
      heure_debut: classe?.heure_debut?.slice(0, 5) ?? '', heure_fin: classe?.heure_fin?.slice(0, 5) ?? '', groupe: classe?.groupe ?? '',
    },
  })
  const run = async (fn: () => Promise<void>) => { setErreur(null); try { await fn() } catch (e) { setErreur((e as Error).message) } }
  const submit = handleSubmit((v) => run(() => onSubmit({
    id: classe?.id, nom_classe: v.nom_classe, teacher_id: v.teacher_id || null,
    jour_semaine: v.jour_semaine === '' ? null : Number(v.jour_semaine), heure_debut: v.heure_debut || null, heure_fin: v.heure_fin || null,
    groupe: v.groupe || null, exempte_cotisation: sansCotisation, complementaire,
  })))
  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <TextField label={t('admin.forms.className')} placeholder="Ex. Coran Niveau 2" error={errors.nom_classe?.message} {...register('nom_classe')} />
      <SelectField label="Professeur principal" {...register('teacher_id')}>
        <option value="">— {t('admin.forms.noTeacher')}</option>
        {teachers.map((p) => <option key={p.id} value={p.id}>{p.prenom} {p.nom}</option>)}
      </SelectField>
      <SelectField label="Groupe (grands le matin le samedi et en vacances, l’inverse le mercredi)" {...register('groupe')}>
        <option value="">— Non précisé —</option><option value="GRANDS">Grands</option><option value="PETITS">Petits</option>
      </SelectField>
      <div className="grid grid-cols-3 gap-3">
        <SelectField label={t('admin.forms.day')} {...register('jour_semaine')}>
          <option value="">—</option>
          {[1, 2, 3, 4, 5, 6, 0].map((j) => <option key={j} value={j}>{JOURS[j]}</option>)}
        </SelectField>
        <TextField label={t('admin.forms.start')} type="time" {...register('heure_debut')} />
        <TextField label={t('admin.forms.end')} type="time" error={errors.heure_fin?.message} {...register('heure_fin')} />
      </div>
      <label className="flex min-h-11 items-start gap-3 rounded-xl bg-surface-2 p-3 text-sm">
        <input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0 accent-[var(--c-primary)]" checked={sansCotisation} onChange={(e) => setSansCotisation(e.target.checked)} />
        <span><span className="font-medium">Non soumise à cotisation</span><span className="block text-xs text-muted">Les élèves de cette classe ne comptent pas dans la cotisation de leur famille, même s'ils suivent une autre classe (ex. classes 10).</span></span>
      </label>
      <label className="flex min-h-11 items-start gap-3 rounded-xl bg-surface-2 p-3 text-sm">
        <input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0 accent-[var(--c-primary)]" checked={complementaire} onChange={(e) => setComplementaire(e.target.checked)} />
        <span><span className="font-medium">Classe complémentaire</span><span className="block text-xs text-muted">Pas de cotisation pour cette classe ; l'élève qui suit aussi une classe ordinaire paie pour celle-ci (ex. HIFDH).</span></span>
      </label>
      {erreur && <p role="alert" className="text-sm text-danger">{erreur}</p>}
      <Button type="submit" size="lg" block disabled={isSubmitting}>{t('common.save')}</Button>
      {onDelete && (
        <Button variant="danger" block onClick={() => { if (window.confirm(t('admin.forms.confirmDeleteClass'))) void run(onDelete) }}>
          {t('admin.forms.deleteClass')}
        </Button>
      )}
    </form>
  )
}
