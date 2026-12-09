import { Search, X } from 'lucide-react'
import { forwardRef, useMemo, useState, type KeyboardEvent } from 'react'
import { formatCents } from '../../lib/format'
import { t } from '../../lib/i18n'
import type { FamilyBalance, StudentLite } from '../../lib/types'
import { enfantsParFamille, familleCorrespond, nomsResponsables } from '../../lib/search'
import { inputClass } from '../ui/Field'

/** Recherche instantanée (famille, responsable, téléphone, prénom d'élève) avec navigation au clavier. */
export const FamilyPicker = forwardRef<HTMLInputElement, {
  families: FamilyBalance[]
  students: StudentLite[]
  value: string
  onChange: (familyId: string) => void
  error?: string
}>(function FamilyPicker({ families, students, value, onChange, error }, ref) {
  const [q, setQ] = useState('')
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const selected = families.find((f) => f.family_id === value)

  const results = useMemo(() => {
    if (!q.trim()) return families.slice(0, 8)
    const enfants = enfantsParFamille(students)
    return families.filter((f) => familleCorrespond(q, f, enfants.get(f.family_id))).slice(0, 8)
  }, [q, families, students])

  const choose = (id: string) => { onChange(id); setQ(''); setOpen(false) }
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setOpen(true); setActive((a) => Math.min(a + 1, results.length - 1)) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)) }
    else if (e.key === 'Enter' && open && results[active]) { e.preventDefault(); choose(results[active]!.family_id) }
    else if (e.key === 'Escape') setOpen(false)
  }

  if (selected) {
    return (
      <div className="flex min-h-12 items-center gap-3 rounded-xl bg-primary-soft px-3 text-primary">
        <div className="min-w-0 flex-1">
          <div className="break-words font-semibold">{selected.nom_famille.toUpperCase()} {selected.resp1_prenom}</div>
          <div className="break-words text-xs">{selected.code_famille && `${selected.code_famille} · `}{nomsResponsables(selected)} · {selected.resp1_tel}</div>
        </div>
        <button type="button" onClick={() => onChange('')} aria-label="Changer de famille"
          className="grid h-11 w-11 place-items-center rounded-xl hover:bg-primary/10"><X aria-hidden size={18} /></button>
      </div>
    )
  }

  return (
    <div className="relative">
      <Search aria-hidden size={18} className="pointer-events-none absolute start-3 top-3.5 text-muted" />
      <input ref={ref} role="combobox" aria-expanded={open} aria-controls="family-results" aria-invalid={!!error}
        aria-activedescendant={open && results[active] ? `fam-${results[active]!.family_id}` : undefined}
        value={q} onChange={(e) => { setQ(e.target.value); setOpen(true); setActive(0) }} onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)} onKeyDown={onKey}
        placeholder={t('payments.pickFamily')} aria-label={t('payments.family')} className={`${inputClass} ps-10`} />
      {error && <p className="mt-1 text-sm text-danger">{error}</p>}
      {open && results.length > 0 && (
        <ul id="family-results" role="listbox" className="absolute inset-x-0 top-full z-20 mt-1 max-h-80 overflow-y-auto rounded-xl bg-surface py-1 shadow-lg ring-1 ring-line">
          {results.map((f, i) => (
            <li key={f.family_id} id={`fam-${f.family_id}`} role="option" aria-selected={i === active}
              onMouseDown={(e) => { e.preventDefault(); choose(f.family_id) }} onMouseEnter={() => setActive(i)}
              className={`flex min-h-12 cursor-pointer items-center justify-between gap-2 px-3 ${i === active ? 'bg-primary-soft' : ''}`}>
              <span className="min-w-0">
                <span className="block break-words font-medium">{f.nom_famille.toUpperCase()} {f.resp1_prenom}</span>
                <span className="block break-words text-xs text-muted">{f.code_famille && `${f.code_famille} · `}{nomsResponsables(f)} · {f.nb_eleves} élève(s)</span>
              </span>
              <span className={`text-sm font-semibold tabular-nums ${f.solde_cents > 0 ? 'text-danger' : 'text-success'}`}>
                {f.solde_cents > 0 ? formatCents(f.solde_cents) : '✓'}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
})
