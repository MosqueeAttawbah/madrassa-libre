import { useParametres } from './hooks/session'
import { normaliser } from './search'
import type { Payment, StudentAdmin } from './types'

/**
 * Personnes habilitées à recevoir un paiement : réglées par l'administrateur (Administration → Structure).
 * Liste vide = pas de contrôle (saisie libre de l'encaisseur).
 */
export const useEncaisseurs = (): string[] => useParametres().data?.encaisseurs ?? []

/** Mots significatifs d'un nom (tolère une lettre finale en plus ou en moins : Yacin / Yacine). */
const mots = (s: string) => normaliser(s).split(/[^a-z0-9]+/).filter((m) => m.length >= 3).map((m) => m.slice(0, Math.max(3, m.length - 1)))

/** Nom de la liste correspondant à l'encaisseur saisi, sinon null. */
export function encaisseurReconnu(nom: string | null | undefined, liste: readonly string[]): string | null {
  const n = normaliser(nom)
  return liste.find((e) => { const m = mots(e); return m.length > 0 && m.every((x) => n.includes(x)) }) ?? null
}

/** Paiement à signaler : pas reçu par une personne habilitée (les paiements en ligne HelloAsso ne sont pas concernés). */
export const paiementASignaler = (p: Payment, liste: readonly string[]) =>
  liste.length > 0 && !p.annule && p.mode_paiement !== 'HELLOASSO' && p.mode_paiement !== 'PAYPAL' && !encaisseurReconnu(p.encaisse_par_nom, liste)

function distance(a: string, b: string) {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j)
  for (let i = 1; i <= a.length; i++) {
    const cur = [i]
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j]! + 1, cur[j - 1]! + 1, prev[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1))
    prev = cur
  }
  return prev[b.length]!
}

/** Élèves actifs probablement en double : même nom, prénom identique ou à une lettre près (Falah / Falha). */
export function doublonsEleves(eleves: StudentAdmin[]): [StudentAdmin, StudentAdmin][] {
  const actifs = eleves.filter((s) => s.statut === 'ACTIF')
  const out: [StudentAdmin, StudentAdmin][] = []
  for (let i = 0; i < actifs.length; i++)
    for (let j = i + 1; j < actifs.length; j++) {
      const a = actifs[i]!, b = actifs[j]!
      if (normaliser(a.nom) !== normaliser(b.nom)) continue
      const pa = normaliser(a.prenom), pb = normaliser(b.prenom)
      if (a.date_naissance && b.date_naissance && a.date_naissance !== b.date_naissance) continue
      const d = distance(pa, pb)
      if (pa === pb || (Math.min(pa.length, pb.length) >= 4 && (d <= 1 || (d <= 2 && [...pa].sort().join() === [...pb].sort().join())))) out.push([a, b])
    }
  return out
}
