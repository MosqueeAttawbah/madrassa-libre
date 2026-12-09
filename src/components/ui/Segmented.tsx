/** Sélecteur segmenté (filtres, onglets) : radiogroup accessible au clavier. */
export function Segmented<T extends string>({ value, onChange, options, label, className = '' }: {
  value: T
  onChange: (v: T) => void
  options: { value: T; label: string; count?: number }[]
  label: string
  className?: string
}) {
  return (
    <div role="radiogroup" aria-label={label} className={`inline-flex gap-1 overflow-x-auto rounded-full bg-surface-2 p-1 ${className}`}>
      {options.map((o) => (
        <button key={o.value} type="button" role="radio" aria-checked={value === o.value} onClick={() => onChange(o.value)}
          className={`pressable min-h-9 shrink-0 rounded-full px-3.5 text-sm font-medium transition-colors duration-150 ${
            value === o.value ? 'bg-surface text-ink shadow-sm' : 'text-muted hover:text-ink'}`}>
          {o.label}{o.count !== undefined && <span className="ms-1.5 tabular-nums opacity-70">{o.count}</span>}
        </button>
      ))}
    </div>
  )
}
