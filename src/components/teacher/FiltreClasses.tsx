import { ChevronDown, SlidersHorizontal } from 'lucide-react'
import { useState } from 'react'
import type { useAffichageClasses } from '../../lib/hooks/classesAffichage'

type Affichage = ReturnType<typeof useAffichageClasses>

/** Choix des classes affichées : toutes cochées par défaut. */
export function FiltreClasses({ classes, affichage }: { classes: { id: string; nom: string }[]; affichage: Affichage }) {
  const [ouvert, setOuvert] = useState(false)
  if (classes.length < 2) return null
  const nb = classes.filter((c) => affichage.visible(c.id)).length
  return (
    <div className="rounded-2xl bg-surface ring-1 ring-line">
      <button type="button" aria-expanded={ouvert} onClick={() => setOuvert((o) => !o)}
        className="flex min-h-11 w-full items-center gap-2 px-4 py-2 text-sm font-medium">
        <SlidersHorizontal aria-hidden size={16} className="text-primary" />
        <span className="flex-1 text-start">Classes affichées : {nb === classes.length ? 'toutes' : `${nb} sur ${classes.length}`}</span>
        <ChevronDown aria-hidden size={16} className={`text-muted transition-transform ${ouvert ? 'rotate-180' : ''}`} />
      </button>
      {ouvert && (
        <div className="space-y-2 border-t border-line px-4 py-3">
          <div className="flex flex-wrap gap-2">
            {classes.map((c) => {
              const coche = affichage.visible(c.id)
              const couleur = affichage.couleurs[c.id]
              return (
                <label key={c.id}
                  className={`pressable flex min-h-10 cursor-pointer items-center gap-2 rounded-full px-3 py-1.5 text-sm ring-1 ${coche ? 'ring-primary/40' : 'opacity-60 ring-line'}`}
                  style={couleur ? { background: `color-mix(in srgb, ${couleur} var(--mix-couleur-classe), var(--color-surface))` } : undefined}>
                  <input type="checkbox" className="h-4 w-4 accent-primary" checked={coche} onChange={() => affichage.basculer(c.id)} />
                  {c.nom}
                </label>
              )
            })}
          </div>
          {nb < classes.length && (
            <button type="button" className="text-sm font-medium text-primary underline" onClick={affichage.toutAfficher}>Tout afficher</button>
          )}
        </div>
      )}
    </div>
  )
}
