import { zodResolver } from '@hookform/resolvers/zod'
import { Plus, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import type { z } from 'zod'
import { todayIso } from '../../lib/format'
import { t } from '../../lib/i18n'
import { familySchema, type FamilyForm as Values } from '../../lib/schemas'
import { normaliser, nomsResponsables } from '../../lib/search'
import type { Classe, EnfantFiche, Family, FamilleLite, FamilyInput } from '../../lib/types'
import { Button } from '../ui/Button'
import { SelectField, TextAreaField, TextField } from '../ui/Field'

const LIENS = (
  <>
    <option value="PERE">{t('relations.PERE')}</option><option value="MERE">{t('relations.MERE')}</option>
    <option value="TUTEUR">{t('relations.TUTEUR')}</option><option value="AUTRE">{t('relations.AUTRE')}</option>
  </>
)
const enfantVide = (nom: string): EnfantFiche & { nomTouche?: boolean } =>
  ({ prenom: '', nom, date_naissance: null, genre: null, class_id: null, infos_importantes: null })

function Ajouter({ children, onClick }: { children: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick}
      className="pressable flex min-h-10 w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-line text-sm font-medium text-primary">
      <Plus aria-hidden size={16} />{children}
    </button>
  )
}

/**
 * Création / modification d'une fiche famille (secrétariat et admin), dans l'ordre de la fiche papier.
 * Code famille attribué automatiquement ; lien « Autre » à préciser ; 2e responsable, n° du domicile et 2e e-mail
 * ajoutés par un bouton ; à la création, un enfant par défaut (nom prérempli d'après le responsable 1) et « Ajouter un enfant ».
 */
export function FamilyForm({ family, existing = [], classes = [], onSubmit, submitLabel }: {
  family?: Family; existing?: FamilleLite[]; classes?: Classe[]
  onSubmit: (input: FamilyInput, enfants: EnfantFiche[]) => Promise<void>; submitLabel?: string; codeHint?: string
}) {
  const creation = !family
  const [erreur, setErreur] = useState<string | null>(null)
  const { register, handleSubmit, watch, setValue, formState: { errors, isSubmitting, dirtyFields } } = useForm<z.input<typeof familySchema>, unknown, Values>({
    resolver: zodResolver(familySchema),
    defaultValues: {
      code_famille: family?.code_famille ?? '', nom_famille: family?.nom_famille ?? '',
      resp1_prenom: family?.resp1_prenom ?? '', resp1_nom: family?.resp1_nom ?? '', resp1_lien: family?.resp1_lien ?? 'PERE', resp1_tel: family?.resp1_tel ?? '',
      resp1_lien_precision: family?.resp1_lien_precision ?? '',
      resp2_prenom: family?.resp2_prenom ?? '', resp2_nom: family?.resp2_nom ?? '', resp2_lien: family?.resp2_lien ?? '', resp2_tel: family?.resp2_tel ?? '',
      resp2_lien_precision: family?.resp2_lien_precision ?? '',
      email_principal: family?.email_principal ?? '', email_secondaire: family?.email_secondaire ?? '', adresse_postale: family?.adresse_postale ?? '',
      tel_domicile: family?.tel_domicile ?? '',
    },
  })
  const [resp2, setResp2] = useState(!!(family?.resp2_prenom || family?.resp2_nom || family?.resp2_tel))
  const [domicile, setDomicile] = useState(!!family?.tel_domicile)
  const [email2, setEmail2] = useState(!!family?.email_secondaire)
  const [enfants, setEnfants] = useState<(EnfantFiche & { nomTouche?: boolean })[]>(creation ? [enfantVide('')] : [])

  // Nom du foyer et nom des enfants préremplis d'après le responsable 1 (modifiables)
  const [nom, tel1, tel2, nomResp1, lien1, lien2] = watch(['nom_famille', 'resp1_tel', 'resp2_tel', 'resp1_nom', 'resp1_lien', 'resp2_lien'])
  useEffect(() => {
    if (!creation) return
    const n = (nomResp1 ?? '').toUpperCase()
    if (!dirtyFields.nom_famille) setValue('nom_famille', n)
    setEnfants((l) => l.map((e) => (e.nomTouche ? e : { ...e, nom: n })))
  }, [nomResp1, creation, dirtyFields.nom_famille, setValue])

  // Homonymes autorisés, mais on signale les familles proches (même téléphone, ou même nom de foyer / de responsable)
  const chiffres = (s: string | null | undefined) => (s ?? '').replace(/\D/g, '').slice(-9)
  const proches = existing.filter((f) => f.id !== family?.id && (
    [tel1, tel2].some((x) => chiffres(x).length === 9 && [f.resp1_tel, f.resp2_tel].some((y) => chiffres(y) === chiffres(x)))
    || (normaliser(nom).length > 1 && [f.nom_famille, f.resp1_nom, f.resp2_nom].some((n) => normaliser(n) === normaliser(nom)))))

  const majEnfant = (i: number, patch: Partial<EnfantFiche & { nomTouche?: boolean }>) => setEnfants((l) => l.map((e, j) => (j === i ? { ...e, ...patch } : e)))
  const enfantsValides = enfants.filter((e) => e.prenom.trim())

  const submit = handleSubmit(async (v) => {
    setErreur(null)
    try {
      await onSubmit({
        id: family?.id, code_famille: v.code_famille || null, nom_famille: v.nom_famille || v.resp1_nom, adresse_postale: v.adresse_postale || null,
        email_principal: v.email_principal || null, email_secondaire: email2 ? v.email_secondaire || null : null,
        resp1_prenom: v.resp1_prenom, resp1_nom: v.resp1_nom || v.nom_famille, resp1_lien: v.resp1_lien, resp1_tel: v.resp1_tel || null,
        resp1_lien_precision: v.resp1_lien === 'AUTRE' ? v.resp1_lien_precision || null : null,
        resp2_prenom: resp2 ? v.resp2_prenom || null : null, resp2_nom: resp2 ? v.resp2_nom || null : null,
        resp2_lien: resp2 ? v.resp2_lien || null : null, resp2_tel: resp2 ? v.resp2_tel || null : null,
        resp2_lien_precision: resp2 && v.resp2_lien === 'AUTRE' ? v.resp2_lien_precision || null : null,
        tel_domicile: domicile ? v.tel_domicile || null : null,
      }, enfantsValides.map(({ nomTouche: _n, ...e }) => e))
    } catch (e) { setErreur((e as Error).message) }
  })

  return (
    <form onSubmit={submit} noValidate className="space-y-5">
      <fieldset className="grid grid-cols-2 gap-3">
        <legend className="col-span-2 mb-1 text-sm font-semibold text-muted">{t('admin.forms.guardian1')}</legend>
        <TextField label={t('admin.forms.firstName')} error={errors.resp1_prenom?.message} {...register('resp1_prenom')} />
        <TextField label={t('admin.forms.lastName')} autoCapitalize="characters" {...register('resp1_nom')} />
        <SelectField label={t('admin.forms.relation')} {...register('resp1_lien')}>{LIENS}</SelectField>
        <TextField label={t('admin.forms.phone')} type="tel" inputMode="tel" error={errors.resp1_tel?.message} hint={t('admin.forms.phoneOptional')} {...register('resp1_tel')} />
        {lien1 === 'AUTRE' && (
          <div className="col-span-2"><TextField label="Lien : préciser" placeholder="Frère, grand-mère, oncle…" error={errors.resp1_lien_precision?.message} {...register('resp1_lien_precision')} /></div>
        )}
      </fieldset>

      <fieldset className="grid grid-cols-2 gap-3">
        <TextField label={t('admin.forms.familyName')} hint={creation ? 'Prérempli d’après le responsable 1' : t('admin.forms.familyNameHint')} autoComplete="off" error={errors.nom_famille?.message} {...register('nom_famille')} />
        {creation
          ? <p className="self-end pb-3 text-sm text-muted">Code famille : attribué automatiquement</p>
          : <TextField label={t('admin.forms.familyCode')} autoComplete="off" {...register('code_famille')} />}
      </fieldset>

      {proches.length > 0 && (
        <div role="status" className="rounded-xl bg-warning-soft p-3 text-sm">
          <p className="font-medium text-warning">{t('admin.forms.possibleDuplicate')}</p>
          <ul className="mt-1 list-disc ps-5">
            {proches.slice(0, 5).map((f) => <li key={f.id}>{f.nom_famille}{f.code_famille && `  (${f.code_famille})`} — {nomsResponsables(f)} · {f.resp1_tel}</li>)}
          </ul>
        </div>
      )}

      {resp2 ? (
        <fieldset className="grid grid-cols-2 gap-3">
          <legend className="col-span-2 mb-1 flex w-full items-center justify-between text-sm font-semibold text-muted">
            Responsable 2
            <button type="button" className="text-xs font-medium text-danger" onClick={() => setResp2(false)}>Retirer</button>
          </legend>
          <TextField label={t('admin.forms.firstName')} {...register('resp2_prenom')} />
          <TextField label={t('admin.forms.lastName')} autoCapitalize="characters" {...register('resp2_nom')} />
          <SelectField label={t('admin.forms.relation')} error={errors.resp2_lien?.message} {...register('resp2_lien')}><option value="">—</option>{LIENS}</SelectField>
          <TextField label={t('admin.forms.phone')} type="tel" inputMode="tel" error={errors.resp2_tel?.message} {...register('resp2_tel')} />
          {lien2 === 'AUTRE' && (
            <div className="col-span-2"><TextField label="Lien : préciser" placeholder="Frère, grand-mère, oncle…" error={errors.resp2_lien_precision?.message} {...register('resp2_lien_precision')} /></div>
          )}
        </fieldset>
      ) : <Ajouter onClick={() => setResp2(true)}>Ajouter un responsable</Ajouter>}

      <fieldset className="space-y-3">
        <TextField label={t('admin.forms.address')} {...register('adresse_postale')} />
        {domicile
          ? <TextField label="Téléphone du domicile" type="tel" inputMode="tel" error={errors.tel_domicile?.message} {...register('tel_domicile')} />
          : <Ajouter onClick={() => setDomicile(true)}>Ajouter un n° (domicile)</Ajouter>}
        <TextField label={t('admin.forms.email')} type="email" inputMode="email" error={errors.email_principal?.message} {...register('email_principal')} />
        {email2
          ? <TextField label="2e e-mail (les relances partent aux deux)" type="email" inputMode="email" error={errors.email_secondaire?.message} {...register('email_secondaire')} />
          : <Ajouter onClick={() => setEmail2(true)}>Ajouter un e-mail</Ajouter>}
      </fieldset>

      {creation && (
        <fieldset className="space-y-3">
          <legend className="mb-1 text-sm font-semibold text-muted">Enfant(s) scolarisé(s)</legend>
          {enfants.map((e, i) => (
            <div key={i} className="space-y-3 rounded-2xl bg-surface-2 p-3">
              <div className="flex items-center justify-between text-sm font-semibold">
                Enfant {i + 1}
                {enfants.length > 1 && (
                  <button type="button" aria-label={`Retirer l’enfant ${i + 1}`} className="pressable rounded-lg p-1 text-muted" onClick={() => setEnfants(enfants.filter((_, j) => j !== i))}>
                    <Trash2 aria-hidden size={16} />
                  </button>
                )}
              </div>
              <div className="grid grid-cols-2 gap-3">
                <TextField label="Prénom" value={e.prenom} onChange={(ev) => majEnfant(i, { prenom: ev.target.value })} />
                <TextField label="Nom" hint="Prérempli, modifiable" value={e.nom} autoCapitalize="characters"
                  onChange={(ev) => majEnfant(i, { nom: ev.target.value.toUpperCase(), nomTouche: true })} />
                <TextField label="Date de naissance" type="date" max={todayIso()} value={e.date_naissance ?? ''}
                  onChange={(ev) => majEnfant(i, { date_naissance: ev.target.value || null })} />
                <SelectField label="Fille / garçon" value={e.genre ?? ''} onChange={(ev) => majEnfant(i, { genre: (ev.target.value || null) as EnfantFiche['genre'] })}>
                  <option value="">—</option><option value="F">Fille</option><option value="M">Garçon</option>
                </SelectField>
              </div>
              {classes.length > 0 && (
                <SelectField label="Classe" value={e.class_id ?? ''} onChange={(ev) => majEnfant(i, { class_id: ev.target.value || null })}>
                  <option value="">— à choisir plus tard —</option>
                  {classes.map((c) => <option key={c.id} value={c.id}>{c.nom_classe}</option>)}
                </SelectField>
              )}
              <TextAreaField label="Observations (allergie, handicap…)" rows={1} maxLength={500} value={e.infos_importantes ?? ''}
                onChange={(ev) => majEnfant(i, { infos_importantes: ev.target.value || null })} />
            </div>
          ))}
          <Ajouter onClick={() => setEnfants([...enfants, enfantVide((nomResp1 ?? '').toUpperCase())])}>Ajouter un enfant</Ajouter>
        </fieldset>
      )}

      {erreur && <p role="alert" className="text-sm text-danger">{erreur}</p>}
      <Button type="submit" size="lg" block disabled={isSubmitting}>
        {submitLabel ?? (creation && enfantsValides.length ? `Enregistrer la famille et ${enfantsValides.length} enfant(s)` : t('common.save'))}
      </Button>
    </form>
  )
}
