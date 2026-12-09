/**
 * Recherche tolérante, utilisée par tous les champs de recherche de l'application :
 *  - sans accents ni majuscules : « ines » trouve « Inès », « aicha » trouve « Aïcha » ;
 *  - tirets, apostrophes et barres ignorés : « el amrani » trouve « EL-AMRANI », « benali diallo » trouve « BENALI / DIALLO » ;
 *  - mots dans n'importe quel ordre : « karim benali » = « benali karim » ;
 *  - téléphones comparés sur les chiffres seuls : « 0611 », « 06 11 », « +33 6 11 » trouvent « 06 11 22 33 44 ».
 * Même règle que la fonction SQL public.sans_accents() pour les rapprochements faits par la base.
 */
export function normaliser(s: string | null | undefined): string {
  return (s ?? '')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/œ/gi, 'oe').replace(/æ/gi, 'ae')
    .toLowerCase()
    .replace(/[-'’.,/_()]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

const chiffres = (s: string) => s.replace(/\D/g, '')
/** +33 6 11… et 06 11… deviennent tous deux 0611… */
const versNational = (n: string) => (n.startsWith('33') && n.length >= 11 ? `0${n.slice(2)}` : n.startsWith('0033') ? `0${n.slice(4)}` : n)

/** Vrai si la recherche correspond à au moins un des champs fournis (tous les mots doivent être présents). */
export function correspond(recherche: string, ...champs: (string | null | undefined)[]): boolean {
  const q = recherche.trim()
  if (!q) return true
  const texte = normaliser(champs.join(' '))
  // Recherche purement numérique (téléphone) : comparaison sur les chiffres
  if (!/[a-zA-ZÀ-ɏ]/.test(q) && chiffres(q).length >= 3) {
    // « +33 7 15 » (même partiel) se compare comme « 07 15 »
    const d = chiffres(q)
    const cible = /^\s*(\+|00)33/.test(q) ? `0${d.replace(/^0{0,2}33/, '')}` : versNational(d)
    return champs.some((c) => c && versNational(chiffres(c)).includes(cible)) || texte.includes(normaliser(q))
  }
  return normaliser(q).split(' ').every((mot) => texte.includes(mot))
}

/** Nom affichable des responsables, en précisant le nom de chacun s'il diffère du nom du foyer. */
export function nomsResponsables(f: {
  nom_famille: string; resp1_prenom: string; resp1_nom?: string | null; resp2_prenom?: string | null; resp2_nom?: string | null
}): string {
  const un = (prenom: string | null | undefined, nom: string | null | undefined) =>
    [prenom, nom && normaliser(nom) !== normaliser(f.nom_famille) ? nom : null].filter(Boolean).join(' ')
  return [un(f.resp1_prenom, f.resp1_nom), un(f.resp2_prenom, f.resp2_nom)].filter(Boolean).join(' · ')
}

interface FamilleCherchable {
  nom_famille: string; code_famille?: string | null; email_principal?: string | null
  resp1_prenom: string; resp1_nom?: string | null; resp1_tel: string | null
  resp2_prenom?: string | null; resp2_nom?: string | null; resp2_tel?: string | null
}

/** Prénoms et noms des enfants, regroupés par famille (pour chercher une famille par le prénom d'un enfant). */
export function enfantsParFamille(eleves: { family_id: string; prenom: string; nom: string }[]): Map<string, string[]> {
  const m = new Map<string, string[]>()
  for (const e of eleves) m.set(e.family_id, [...(m.get(e.family_id) ?? []), `${e.prenom} ${e.nom}`])
  return m
}

/** Une famille correspond si la recherche vise le foyer, son code, l'un des responsables (nom propre compris), un téléphone, l'e-mail ou un enfant. */
export const familleCorrespond = (q: string, f: FamilleCherchable, enfants: string[] = []) =>
  correspond(q, f.nom_famille, f.code_famille, f.email_principal, f.resp1_prenom, f.resp1_nom, f.resp1_tel,
    f.resp2_prenom, f.resp2_nom, f.resp2_tel, ...enfants)