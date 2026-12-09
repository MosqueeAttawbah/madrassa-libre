import { ArrowDown, ArrowUp, ChevronRight } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { formatCents, formatDate } from '../../lib/format'
import { t } from '../../lib/i18n'
import { nomsResponsables } from '../../lib/search'
import type { FamilyBalance } from '../../lib/types'

type Col = 'nom_famille' | 'nb_eleves' | 'total_du_cents' | 'total_regle_cents' | 'solde_cents' | 'dernier_paiement'

/** Soldes des familles : tableau triable sur desktop, cartes sur mobile. */
export function FamilyBalanceTable({ rows }: { rows: FamilyBalance[] }) {
  const [tri, setTri] = useState<{ col: Col; asc: boolean }>({ col: 'solde_cents', asc: false })
  const sorted = [...rows].sort((a, b) => {
    const va = a[tri.col] ?? ''
    const vb = b[tri.col] ?? ''
    const c = typeof va === 'number' && typeof vb === 'number' ? va - vb : String(va).localeCompare(String(vb), 'fr')
    return tri.asc ? c : -c
  })
  const th = (col: Col, label: string, end = false) => (
    <th aria-sort={tri.col === col ? (tri.asc ? 'ascending' : 'descending') : 'none'} className={end ? 'text-end' : 'text-start'}>
      <button onClick={() => setTri((s) => ({ col, asc: s.col === col ? !s.asc : col === 'nom_famille' }))}
        className={`inline-flex min-h-10 items-center gap-1 font-medium hover:text-ink ${end ? 'flex-row-reverse' : ''}`}>
        {label}
        {tri.col === col && (tri.asc ? <ArrowUp aria-hidden size={12} /> : <ArrowDown aria-hidden size={12} />)}
      </button>
    </th>
  )
  const solde = (c: number) => <span className={`font-semibold tabular-nums ${c > 0 ? 'text-danger' : 'text-success'}`}>{c > 0 ? formatCents(c) : t('family.upToDate')}</span>

  return (
    <>
      <table className="hidden w-full text-sm lg:table">
        <thead className="border-b border-line text-xs text-muted">
          <tr>
            <th className="ps-4" />
            {th('nom_famille', t('families.cols.family'))}
            <th className="text-start font-medium">{t('families.cols.guardian')}</th>
            {th('nb_eleves', t('families.cols.pupils'), true)}
            {th('total_du_cents', t('families.cols.due'), true)}
            {th('total_regle_cents', t('families.cols.paid'), true)}
            {th('solde_cents', t('families.cols.balance'), true)}
            {th('dernier_paiement', t('families.cols.last'), true)}
            <th className="pe-4" />
          </tr>
        </thead>
        <tbody>
          {sorted.map((f) => (
            <tr key={f.family_id} className="border-b border-line/60 last:border-0 hover:bg-surface-2">
              <td className="ps-4" />
              <td className="py-2 font-semibold"><Link to={`/families/${f.family_id}`} className="hover:underline">{f.nom_famille}</Link>{f.code_famille && <span className="ms-2 font-mono text-xs font-normal text-muted">{f.code_famille}</span>}</td>
              <td className="text-muted">{nomsResponsables(f)} · {f.resp1_tel}</td>
              <td className="text-end tabular-nums">{f.nb_eleves}</td>
              <td className="text-end tabular-nums">{formatCents(f.total_du_cents)}</td>
              <td className="text-end tabular-nums">{formatCents(f.total_regle_cents)}</td>
              <td className="text-end">{solde(f.solde_cents)}</td>
              <td className="text-end text-muted">{f.dernier_paiement ? formatDate(f.dernier_paiement) : '—'}</td>
              <td className="pe-4 text-end"><Link to={`/families/${f.family_id}`} aria-label={f.nom_famille} className="inline-grid h-9 w-9 place-items-center rounded-lg hover:bg-surface"><ChevronRight aria-hidden size={16} className="rtl:rotate-180" /></Link></td>
            </tr>
          ))}
        </tbody>
      </table>

      <ul className="space-y-2 lg:hidden">
        {sorted.map((f) => (
          <li key={f.family_id}>
            <Link to={`/families/${f.family_id}`} className="pressable flex items-center gap-3 rounded-2xl bg-surface p-4 ring-1 ring-line">
              <div className="min-w-0 flex-1">
                <div className="break-words font-semibold">{f.nom_famille}{f.code_famille && <span className="ms-2 font-mono text-xs font-normal text-muted">{f.code_famille}</span>}</div>
                <div className="break-words text-sm text-muted">{nomsResponsables(f)} · {f.nb_eleves} élève(s)</div>
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-surface-2">
                  <div className="h-full rounded-full bg-primary" style={{ width: `${f.total_du_cents ? Math.min(100, (100 * f.total_regle_cents) / f.total_du_cents) : 100}%` }} />
                </div>
              </div>
              {solde(f.solde_cents)}
            </Link>
          </li>
        ))}
      </ul>
    </>
  )
}

/** Export CSV (séparateur « ; » et BOM UTF-8 pour Excel en français). */
export function exportBalancesCsv(rows: FamilyBalance[]) {
  // Neutralise l'injection de formules (=, +, -, @) à l'ouverture dans Excel / LibreOffice
  const e = (v: string | number) => {
    const s = String(v)
    const sur = typeof v === 'string' && /^[=+\-@\t\r]/.test(s) && !/^-?\d+(,\d+)?$/.test(s) ? `'${s}` : s
    return `"${sur.replace(/"/g, '""')}"`
  }
  const eur = (c: number) => (c / 100).toFixed(2).replace('.', ',')
  const lignes = [
    ['Famille', 'Responsable', 'Téléphone', 'E-mail', 'Élèves', 'Dû', 'Payé', 'Solde', 'Dernier paiement'].map(e).join(';'),
    ...rows.map((f) => [f.nom_famille, `${f.resp1_prenom} ${f.resp1_nom}`, f.resp1_tel ?? f.resp2_tel ?? '', f.email_principal ?? '', f.nb_eleves,
      eur(f.total_du_cents), eur(f.total_regle_cents), eur(f.solde_cents), f.dernier_paiement ? formatDate(f.dernier_paiement) : ''].map(e).join(';')),
  ]
  const blob = new Blob(['﻿' + lignes.join('\r\n')], { type: 'text/csv;charset=utf-8' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = `soldes-familles-${new Date().toISOString().slice(0, 10)}.csv`
  a.click()
  URL.revokeObjectURL(a.href)
}
