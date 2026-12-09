/**
 * Estimation du nombre de SMS facturés pour un texte.
 * GSM-7 (alphabet standard, accents usuels é è à ù inclus) : 160 caractères, puis 153 par segment.
 * Dès qu'un caractère hors GSM-7 apparaît (ê, â, î, ô, ç minuscule, emoji…) : Unicode, 70 puis 67 par segment.
 */
const GSM7 = new Set(
  '@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !"#¤%&\'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà',
)
const GSM7_EXT = new Set('^{}\\[~]|€') // comptent double

export function segmentsSms(texte: string): { segments: number; unicode: boolean; caracteres: number } {
  const chars = [...texte]
  const unicode = chars.some((c) => !GSM7.has(c) && !GSM7_EXT.has(c))
  const longueur = unicode ? chars.length : chars.reduce((n, c) => n + (GSM7_EXT.has(c) ? 2 : 1), 0)
  const [simple, multi] = unicode ? [70, 67] : [160, 153]
  return { segments: longueur <= simple ? 1 : Math.ceil(longueur / multi), unicode, caracteres: longueur }
}

/** Caractères à remplacer pour rester en GSM-7 (SMS deux fois moins chers). */
export function versGsm7(texte: string): string {
  return texte.replace(/[êë]/g, 'e').replace(/[âä]/g, 'a').replace(/[îï]/g, 'i').replace(/[ôö]/g, 'o').replace(/[ûü]/g, 'u')
    .replace(/ç/g, 'c').replace(/[’‘]/g, "'").replace(/[«»“”]/g, '"').replace(/[–—]/g, '-').replace(/…/g, '...')
}
