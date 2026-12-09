import { fr } from './fr'

type Dict = typeof fr
type Leaves<T, P extends string = ''> = {
  [K in keyof T & string]: T[K] extends string ? `${P}${K}` : T[K] extends readonly unknown[] ? never : Leaves<T[K], `${P}${K}.`>
}[keyof T & string]

export type I18nKey = Leaves<Dict>

const dict: Dict = fr

/** t('teacher.validate', { n: 3 }) → « Valider l'appel (3) » */
export function t(key: I18nKey, params?: Record<string, string | number>): string {
  let v: unknown = dict
  for (const part of key.split('.')) v = (v as Record<string, unknown>)[part]
  let s = typeof v === 'string' ? v : key
  if (params) for (const [k, val] of Object.entries(params)) s = s.replaceAll(`{${k}}`, String(val))
  return s
}

/** Accès aux listes et tables du dictionnaire (ex. matières). */
export const dictionary = dict
export const locale = dict.meta.locale
export const direction = dict.meta.dir
