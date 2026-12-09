import { ArrowRight, TriangleAlert } from 'lucide-react'
import { t } from '../../lib/i18n'
import type { Classe, FamilleLite, PendingChange } from '../../lib/types'
import { normaliser, nomsResponsables } from '../../lib/search'
import { inputClass } from '../ui/Field'

const CHAMPS: Record<string, string> = {
  adresse_postale: 'Adresse', email_principal: 'E-mail', resp1_tel: 'Tél. responsable 1',
  resp1_nom: 'Nom responsable 1', resp1_prenom: 'Prénom responsable 1', resp1_lien: 'Lien responsable 1',
  resp2_nom: 'Nom responsable 2', resp2_prenom: 'Prénom responsable 2', resp2_lien: 'Lien responsable 2', resp2_tel: 'Tél. responsable 2',
  nom: 'Nom', prenom: 'Prénom', date_naissance: 'Date de naissance', genre: 'Genre',
}
const lien = (v: unknown) => (v ? t(`relations.${v as 'AUTRE'}`) : '—')
const affiche = (k: string, v: unknown) => k.endsWith('_lien') ? lien(v)
  : k === 'genre' ? (v === 'F' ? 'Fille' : v === 'M' ? 'Garçon' : '—')
  : k === 'date_naissance' && v ? new Date(String(v)).toLocaleDateString('fr-FR') : val(v)
const val = (v: unknown) => (v === null || v === undefined || v === '' ? '—' : String(v))
const digits = (s: string | null | undefined) => (s ?? '').replace(/\D/g, '').slice(-9)

/** Comparaison avant / après adaptée à chaque type de demande. */
export function DiffViewer({ request: r, classes, families, rattachement, onRattachement }: {
  request: PendingChange
  classes: Classe[]
  families: FamilleLite[]
  rattachement: string
  onRattachement?: (id: string) => void
}) {
  const p = r.donnees_proposees
  const avant = r.donnees_avant ?? {}
  const classe = (id: unknown) => classes.find((c) => c.id === id)?.nom_classe ?? '?'

  if (r.table_cible === 'family') {
    return (
      <div className="overflow-hidden rounded-xl ring-1 ring-line">
        <div className="bg-surface-2 px-3 py-2 text-sm font-medium">Famille {val(avant.nom_famille)}</div>
        <dl className="divide-y divide-line text-sm">
          {Object.keys(p).filter((k) => k in CHAMPS).map((k) => (
            <div key={k} className="grid grid-cols-[8rem_1fr] gap-2 px-3 py-2 sm:grid-cols-[10rem_1fr_auto_1fr]">
              <dt className="text-muted">{CHAMPS[k]}</dt>
              <dd className="text-muted line-through sm:no-underline" aria-label={t('admin.current')}>{k.endsWith('_lien') ? lien(avant[k]) : val(avant[k])}</dd>
              <ArrowRight aria-hidden size={14} className="hidden self-center text-muted sm:block rtl:rotate-180" />
              <dd className="col-start-2 font-semibold text-primary sm:col-start-auto" aria-label={t('admin.proposed')}>{k.endsWith('_lien') ? lien(p[k]) : val(p[k])}</dd>
            </div>
          ))}
        </dl>
      </div>
    )
  }

  if (r.table_cible === 'class') {
    const cible = String(p.nom_classe ?? '')
    const existe = classes.find((c) => c.id !== r.record_id && normaliser(c.nom_classe) === normaliser(cible))
    return (
      <div className="space-y-2 text-sm">
        <p className="flex flex-wrap items-center gap-2">
          <span>Liste de</span><span className="rounded-full bg-surface-2 px-2.5 py-1">{val(avant.nom_classe)}</span>
          <ArrowRight aria-hidden size={16} className="text-muted rtl:rotate-180" />
          <span className="rounded-full bg-primary-soft px-2.5 py-1 font-medium text-primary">{cible}</span>
        </p>
        <p className="text-muted">{existe ? t('className.swap', { autre: existe.nom_classe }) : t('className.rename', { nom: cible })}</p>
      </div>
    )
  }

  if (r.table_cible === 'student' && r.action === 'MODIFICATION') {
    const fam = (p.famille ?? null) as Record<string, string> | null
    const famAvant = (avant.famille ?? null) as Record<string, string | null> | null
    const tel = (prenom?: string, lien?: string, num?: string) => num ? `${[t(`relations.${(lien || 'AUTRE') as 'AUTRE'}`), prenom].filter(Boolean).join(' ')} : ${num}` : null
    const ligne = (k: string, de: unknown, vers: unknown, libelle = CHAMPS[k]) => (
      <p key={k}><span className="text-muted">{libelle} : </span>{affiche(k, de)} → <span className="font-semibold text-primary">{affiche(k, vers)}</span></p>
    )
    return (
      <div className="space-y-1 text-sm">
        <p className="font-semibold">{val(avant.eleve)}</p>
        {Object.keys(p).filter((k) => k in CHAMPS).map((k) => ligne(k, avant[k], p[k], `${CHAMPS[k]} de l'élève`))}
        {fam && !famAvant && (
          <>
            <p className="text-muted">Élève sans fiche famille : une fiche sera créée avec</p>
            {[tel(fam.resp1_prenom, fam.resp1_lien, fam.resp1_tel), tel(fam.resp2_prenom, fam.resp2_lien, fam.resp2_tel)].filter(Boolean)
              .map((x) => <p key={x} className="font-semibold text-primary">{x}</p>)}
            {(['resp1', 'resp2'] as const).filter((r) => !fam[`${r}_tel`] && (fam[`${r}_prenom`] || fam[`${r}_nom`])).map((r) => (
              <p key={r} className="font-semibold text-primary">{t(`relations.${(fam[`${r}_lien`] || 'AUTRE') as 'AUTRE'}`)} : {[fam[`${r}_prenom`], fam[`${r}_nom`]].filter(Boolean).join(' ')}</p>
            ))}
          </>
        )}
        {fam && famAvant && (
          <>
            <p className="pt-1 text-muted">Famille {val(famAvant.nom_famille)} (fiche partagée avec les frères et sœurs)</p>
            {Object.keys(fam).filter((k) => k in CHAMPS).map((k) => ligne(k, famAvant[k], fam[k]))}
          </>
        )}
      </div>
    )
  }

  if (r.table_cible === 'class_student') {
    return (
      <p className="flex flex-wrap items-center gap-2 text-sm">
        <span className="font-semibold">{val(avant.eleve)}</span>
        {r.action === 'TRANSFERT_CLASSE' ? (
          <>
            <span className="rounded-full bg-surface-2 px-2.5 py-1">{classe(p.class_id)}</span>
            <ArrowRight aria-hidden size={16} className="text-muted rtl:rotate-180" />
            <span className="rounded-full bg-primary-soft px-2.5 py-1 font-medium text-primary">{classe(p.to_class_id)}</span>
          </>
        ) : (
          <span className="rounded-full bg-surface-2 px-2.5 py-1">{r.action === 'SUPPRESSION' ? '−' : '+'} {classe(p.class_id)}</span>
        )}
      </p>
    )
  }

  // Nouvel élève : détection des familles déjà connues (même téléphone ou même nom)
  const fam = (p.famille ?? {}) as Record<string, string>
  const tel = digits(fam.resp1_tel)
  const proches = families.filter((f) => (tel.length === 9 && [f.resp1_tel, f.resp2_tel].some((x) => digits(x) === tel))
    || (fam.nom_famille && [f.nom_famille, f.resp1_nom, f.resp2_nom].some((n) => normaliser(n) === normaliser(fam.nom_famille))))
  return (
    <div className="space-y-2 text-sm">
      <p>
        <span className="font-semibold">{val(p.prenom)} {val(p.nom)}</span>
        {p.date_naissance ? <span className="text-muted"> · né(e) le {new Date(String(p.date_naissance)).toLocaleDateString('fr-FR')}</span> : null}
        {p.class_id ? <> → <span className="rounded-full bg-primary-soft px-2.5 py-1 font-medium text-primary">{classe(p.class_id)}</span></> : null}
      </p>
      {fam.resp1_tel
        ? <p className="text-muted">{t('requests.guardian')} : {[fam.resp1_prenom, fam.resp1_nom].filter(Boolean).join(' ')} · {fam.resp1_tel}</p>
        : <p className="rounded-lg bg-warning-soft px-2 py-1 text-warning">{t('requests.noFamily')}{(fam.resp1_prenom || fam.resp1_nom) && `  Indications : ${[fam.resp1_prenom, fam.resp1_nom].filter(Boolean).join(' ')}`}</p>}
      {onRattachement && !p.family_id && (
        <label className="block space-y-1">
          <span className="font-medium">{t('admin.attachTo')}</span>
          <select value={rattachement} onChange={(e) => onRattachement(e.target.value)} className={inputClass}>
            <option value="">{t('admin.newFamily', { name: fam.nom_famille ?? '' })}</option>
            {proches.length > 0 && <optgroup label="Correspondances probables">{proches.map((f) => <option key={f.id} value={f.id}>{f.nom_famille}{f.code_famille && `  (${f.code_famille})`} — {nomsResponsables(f)} · {f.resp1_tel}</option>)}</optgroup>}
            <optgroup label="Toutes les familles">{families.map((f) => <option key={f.id} value={f.id}>{f.nom_famille}{f.code_famille && `  (${f.code_famille})`} — {nomsResponsables(f)}</option>)}</optgroup>
          </select>
          {proches.length > 0 && !rattachement && (
            <span className="flex items-center gap-1 text-warning"><TriangleAlert aria-hidden size={14} />{t('admin.probableMatch')}</span>
          )}
        </label>
      )}
    </div>
  )
}
