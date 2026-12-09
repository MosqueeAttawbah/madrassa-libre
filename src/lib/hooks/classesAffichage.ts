import { useCallback, useSyncExternalStore } from 'react'

/**
 * Préférences d'affichage des classes, propres à chaque compte et à chaque appareil :
 * classes masquées (toutes affichées par défaut) et couleur de chaque carte.
 */
export type AffichageClasses = { masquees: string[]; couleurs: Record<string, string> }

/** Tons pâles de la charte LPC Éditions (sauge, pêche, mauve, bordeaux, crème…). */
export const COULEURS_CLASSES = [
  { nom: 'Sauge', hex: '#dfe8e2' },
  { nom: 'Pêche', hex: '#f6e3d5' },
  { nom: 'Mauve', hex: '#ecdfe2' },
  { nom: 'Bordeaux', hex: '#ead3d8' },
  { nom: 'Crème', hex: '#f6efe2' },
  { nom: 'Menthe', hex: '#d9ece4' },
  { nom: 'Ciel', hex: '#dce8f0' },
  { nom: 'Lavande', hex: '#e4e0f0' },
  { nom: 'Sable', hex: '#efe6cf' },
  { nom: 'Rose', hex: '#f5dde3' },
] as const

const VIDE: AffichageClasses = { masquees: [], couleurs: {} }
const cle = (uid: string) => `madrassa.classes.affichage.${uid}`
const abonnes = new Set<() => void>()
const cache = new Map<string, { brut: string | null; val: AffichageClasses }>()

function lire(uid: string): AffichageClasses {
  let brut: string | null = null
  try { brut = localStorage.getItem(cle(uid)) } catch { /* stockage indisponible */ }
  const c = cache.get(uid)
  if (c && c.brut === brut) return c.val
  let val = VIDE
  try {
    const j = brut ? JSON.parse(brut) : null
    if (j && Array.isArray(j.masquees) && typeof j.couleurs === 'object') val = { masquees: j.masquees, couleurs: j.couleurs ?? {} }
  } catch { /* valeur illisible : défaut */ }
  cache.set(uid, { brut, val })
  return val
}

function ecrire(uid: string, val: AffichageClasses) {
  try { localStorage.setItem(cle(uid), JSON.stringify(val)) } catch { /* stockage indisponible */ }
  abonnes.forEach((f) => f())
}

function abonner(f: () => void) {
  abonnes.add(f)
  const surStockage = (e: StorageEvent) => { if (e.key?.startsWith('madrassa.classes.affichage.')) f() }
  window.addEventListener('storage', surStockage)
  return () => { abonnes.delete(f); window.removeEventListener('storage', surStockage) }
}

export function useAffichageClasses(uid: string) {
  const val = useSyncExternalStore(abonner, () => lire(uid), () => VIDE)
  const basculer = useCallback((id: string) => {
    const v = lire(uid)
    ecrire(uid, { ...v, masquees: v.masquees.includes(id) ? v.masquees.filter((x) => x !== id) : [...v.masquees, id] })
  }, [uid])
  const toutAfficher = useCallback(() => ecrire(uid, { ...lire(uid), masquees: [] }), [uid])
  const colorer = useCallback((id: string, hex: string | null) => {
    const v = lire(uid)
    const couleurs = { ...v.couleurs }
    if (hex) couleurs[id] = hex; else delete couleurs[id]
    ecrire(uid, { ...v, couleurs })
  }, [uid])
  return { ...val, visible: (id: string) => !val.masquees.includes(id), basculer, toutAfficher, colorer }
}
