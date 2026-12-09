import type { Classe } from './types'

/**
 * Élève non soumis à cotisation (même règle que recalculer_cotisation en base) :
 * inscrit dans une classe « sans cotisation » (10A/10B), même s'il suit une autre classe,
 * ou inscrit uniquement dans des classes complémentaires (HIFDH).
 */
export function sansCotisation(classIds: string[], classes: Classe[] | undefined): boolean {
  const cl = classIds.map((id) => classes?.find((x) => x.id === id)).filter((c): c is Classe => !!c)
  return cl.some((c) => c.exempte_cotisation) || (cl.length > 0 && cl.every((c) => c.complementaire))
}
