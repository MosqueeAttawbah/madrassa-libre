import { Pipette, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { COULEURS_CLASSES } from '../../lib/hooks/classesAffichage'

/** Pastille ronde : ouvre un choix de couleurs pâles + nuancier libre (avec pipette selon le navigateur). */
export function PastilleCouleur({ couleur, onChange, libelle }: { couleur?: string; onChange: (hex: string | null) => void; libelle: string }) {
  const [ouvert, setOuvert] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!ouvert) return
    const fermer = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) setOuvert(false) }
    const echap = (e: KeyboardEvent) => { if (e.key === 'Escape') setOuvert(false) }
    document.addEventListener('pointerdown', fermer)
    document.addEventListener('keydown', echap)
    return () => { document.removeEventListener('pointerdown', fermer); document.removeEventListener('keydown', echap) }
  }, [ouvert])
  const choisir = (hex: string | null) => { onChange(hex); setOuvert(false) }

  return (
    <div ref={ref} className="relative">
      <button type="button" aria-label={`Couleur de ${libelle}`} aria-expanded={ouvert} onClick={() => setOuvert((o) => !o)}
        className="grid h-11 w-11 place-items-center rounded-full">
        <span className="h-6 w-6 rounded-full ring-2 ring-line shadow-sm" style={{ background: couleur ?? 'var(--color-surface, #fff)' }} />
      </button>
      {ouvert && (
        <div role="dialog" aria-label={`Couleur de ${libelle}`}
          className="absolute end-0 top-12 z-20 w-56 space-y-3 rounded-2xl bg-surface p-3 shadow-lg ring-1 ring-line">
          <div className="grid grid-cols-5 gap-2">
            {COULEURS_CLASSES.map((c) => (
              <button key={c.hex} type="button" title={c.nom} aria-label={c.nom} aria-pressed={couleur === c.hex} onClick={() => choisir(c.hex)}
                className={`h-8 w-8 rounded-full ring-1 ring-line ${couleur === c.hex ? 'outline outline-2 outline-offset-2 outline-primary' : ''}`}
                style={{ background: c.hex }} />
            ))}
          </div>
          <div className="flex items-center gap-2">
            <label className="pressable flex flex-1 cursor-pointer items-center gap-2 rounded-xl px-2 py-1.5 text-sm ring-1 ring-line">
              <Pipette aria-hidden size={16} />Autre couleur
              <input type="color" className="ms-auto h-7 w-9 cursor-pointer rounded border-0 bg-transparent p-0"
                value={couleur ?? '#dfe8e2'} onChange={(e) => onChange(e.target.value)} />
            </label>
            {couleur && (
              <button type="button" aria-label="Retirer la couleur" title="Retirer la couleur" onClick={() => choisir(null)}
                className="pressable grid h-9 w-9 place-items-center rounded-xl ring-1 ring-line"><X aria-hidden size={16} /></button>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
