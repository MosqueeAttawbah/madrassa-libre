import { useCallback, useSyncExternalStore } from 'react'

/**
 * Couleur des étiquettes d'évaluation, propre à chaque compte et à chaque appareil (comme les classes).
 * Clé = identifiant de la première note de l'évaluation : il ne change pas quand l'évaluation est renommée.
 */
type Couleurs = Record<string, string>
const VIDE: Couleurs = {}
const PREFIXE = 'madrassa.evaluations.couleurs.'
const abonnes = new Set<() => void>()
const cache = new Map<string, { brut: string | null; val: Couleurs }>()

function lire(uid: string): Couleurs {
  let brut: string | null = null
  try { brut = localStorage.getItem(PREFIXE + uid) } catch { /* stockage indisponible */ }
  const c = cache.get(uid)
  if (c && c.brut === brut) return c.val
  let val = VIDE
  try { const j = brut ? JSON.parse(brut) : null; if (j && typeof j === 'object' && !Array.isArray(j)) val = j as Couleurs } catch { /* défaut */ }
  cache.set(uid, { brut, val })
  return val
}

function abonner(f: () => void) {
  abonnes.add(f)
  const surStockage = (e: StorageEvent) => { if (e.key?.startsWith(PREFIXE)) f() }
  window.addEventListener('storage', surStockage)
  return () => { abonnes.delete(f); window.removeEventListener('storage', surStockage) }
}

export function useCouleursEvaluations(uid: string) {
  const couleurs = useSyncExternalStore(abonner, () => lire(uid), () => VIDE)
  const colorer = useCallback((id: string, hex: string | null) => {
    const v = { ...lire(uid) }
    if (hex) v[id] = hex; else delete v[id]
    try { localStorage.setItem(PREFIXE + uid, JSON.stringify(v)) } catch { /* stockage indisponible */ }
    abonnes.forEach((f) => f())
  }, [uid])
  return { couleurs, colorer }
}
