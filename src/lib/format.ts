import { format, formatDistanceToNowStrict, parseISO } from 'date-fns'
import { fr } from 'date-fns/locale'

const eur = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' })

/** Les montants circulent en centimes (entiers) et ne sont formatés qu'à l'affichage. */
export const formatCents = (cents: number) => eur.format(cents / 100)

/** Conversion depuis le numeric(10,2) du backend (euros) → centimes, sans erreur d'arrondi flottant. */
export const toCents = (euros: number | string | null | undefined) => Math.round(Number(euros ?? 0) * 100)

/** « 12,50 » ou « 12.5 » → 1250 ; NaN si invalide. */
export const parseAmountToCents = (saisie: string) => {
  const n = Number(saisie.replace(/\s/g, '').replace(',', '.'))
  return Number.isFinite(n) ? Math.round(n * 100) : NaN
}

const d = (iso: string) => (iso.length === 10 ? parseISO(iso) : new Date(iso))
export const formatDate = (iso: string) => format(d(iso), 'dd/MM/yyyy', { locale: fr })
export const formatDateLong = (iso: string) => format(d(iso), 'EEEE d MMMM', { locale: fr })
export const formatDayMonth = (iso: string) => format(d(iso), 'd MMM', { locale: fr })
export const formatDayShort = (iso: string) => format(d(iso), 'EEE d MMM', { locale: fr })
export const formatTime = (iso: string) => format(d(iso), 'HH:mm', { locale: fr })
export const formatMonth = (yyyyMm: string) => format(parseISO(`${yyyyMm}-01`), 'MMM yy', { locale: fr })
export const fromNow = (iso: string) => formatDistanceToNowStrict(d(iso), { locale: fr, addSuffix: true })

/** Date locale AAAA-MM-JJ (évite le décalage UTC de toISOString). */
export const todayIso = () => format(new Date(), 'yyyy-MM-dd')

/** « 06 12 34 56 78 » → « +33612345678 » (numéros français ; l'international est conservé). */
export function phoneE164(tel: string): string {
  const brut = tel.replace(/[^\d+]/g, '')
  if (brut.startsWith('+')) return brut
  if (brut.startsWith('00')) return '+' + brut.slice(2)
  if (brut.startsWith('0')) return '+33' + brut.slice(1)
  return brut
}
export const telHref = (tel: string) => `tel:${phoneE164(tel)}`

export const initials = (prenom?: string | null, nom?: string | null) =>
  `${(prenom ?? '').charAt(0)}${(nom ?? '').charAt(0)}`.toUpperCase()
