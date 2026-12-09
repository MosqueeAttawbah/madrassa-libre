import { APP_URL as BUILD_APP_URL, signature } from './structure'
import { formatCents, formatDate, phoneE164 } from './format'
import { t } from './i18n'
import type { ModePaiement } from './types'

/* Modèles de messages (reçu, relance). Pour une autre langue : dupliquer ces modèles. */

export type Channel = 'whatsapp' | 'sms' | 'email'

export function channelHref(channel: Channel, dest: { tel: string; email: string | null }, sujet: string, texte: string): string | null {
  if (channel === 'whatsapp') return `https://wa.me/${phoneE164(dest.tel).replace('+', '')}?text=${encodeURIComponent(texte)}`
  if (channel === 'sms') return `sms:${phoneE164(dest.tel)}?body=${encodeURIComponent(texte)}`
  return dest.email ? `mailto:${dest.email}?subject=${encodeURIComponent(sujet)}&body=${encodeURIComponent(texte)}` : null
}

export function messageRecu(p: {
  etablissement: string; prenomResp: string; nomFamille: string; montantCents: number; mode: ModePaiement
  date: string; reference: string; soldeCents: number
}): string {
  return [
    `Assalamou alaykoum ${p.prenomResp},`,
    '',
    `${p.etablissement} confirme la réception de votre règlement de ${formatCents(p.montantCents)} ` +
      `(${t(`payments.methods.${p.mode}`).toLowerCase()}) le ${formatDate(p.date)} pour la famille ${p.nomFamille}.`,
    `Reçu n° ${p.reference}.`,
    p.soldeCents > 0 ? `Reste à régler pour l'année : ${formatCents(p.soldeCents)}.` : 'Votre cotisation annuelle est intégralement réglée. Merci !',
    '',
    'Barak Allahou fikoum.',
  ].join('\n')
}

/** Adresse de l'application (identifiants, espace famille) : réglée au build (VITE_APP_URL), sinon l'adresse du site ouvert. */
export const APP_URL = BUILD_APP_URL || (typeof window !== 'undefined' && !window.location.origin.startsWith('capacitor') ? window.location.origin : '')

const pluriel = (n: number, mot: string) => `${n} ${mot}${n > 1 ? 's' : ''}`

/** Montants sans espace insécable (meilleur rendu dans WhatsApp / SMS). */
const euros = (c: number) => formatCents(c).replace(/[\u202f\u00a0]/g, ' ')

/**
 * Relance détaillée. Lien de paiement, IBAN et signature viennent des réglages de la structure
 * (Administration → Structure) : une option absente n'est pas proposée.
 */
export function messageRelance(p: {
  prenomResp: string; nomResp: string; nbEnfants: number; soldeCents: number; totalDuCents: number; totalRegleCents: number; annee: string
  lienPaiement?: string | null; iban?: string | null; etablissement?: string | null
}): string {
  const options: string[][] = []
  if (p.lienPaiement) options.push([
    `💻 En ligne via notre lien sécurisé : ${p.lienPaiement}`,
    '',
    '(⚠️ Astuce : Sur la page de récapitulatif avant de payer, pensez à cliquer sur « Modifier > Autre montant » et à entrer 0 pour supprimer la contribution facultative suggérée par la plateforme).',
  ])
  options.push(['📍 Au secrétariat (espèces, chèque, CB)'])
  if (p.iban) options.push(['🏦 Par virement (ponctuel ou mensuel) avec le motif « Madrassa » :', '', p.iban])
  const nb = ['', 'une option', '2 options', '3 options'][options.length]
  return [
    'Assalamou alaykoum,',
    '',
    `Sauf erreur de notre part, il reste ${euros(p.soldeCents)} à régler pour la cotisation ${p.annee} de la famille ${p.nomResp} ${p.prenomResp} ` +
      `(${pluriel(p.nbEnfants, 'enfant')} – Total : ${euros(p.totalDuCents)}, déjà réglé : ${euros(p.totalRegleCents)}).`,
    '',
    options.length > 1 ? `Afin de régulariser la situation, ${nb} s'offrent à vous :` : 'Afin de régulariser la situation :',
    '',
    ...options.flatMap((o, i) => [...(options.length > 1 ? [o[0]!.replace(/^(\S+) /, `$1 ${i + 1}. `), ...o.slice(1)] : o), '']),
    "💡 En cas de difficulté ou de question, n'hésitez surtout pas à vous rapprocher du secrétariat, nous restons à votre écoute.",
    '',
    'Barak Allahou fikoum pour votre confiance et votre compréhension.',
    '',
    signature(p.etablissement),
  ].join('\n')
}

/** Libellé d'un bouton de relance : « 4 enfants - 560 € dû (100 € réglé) ». */
export const resumeRelance = (f: { nb_eleves: number; solde_cents: number; total_regle_cents: number }) =>
  `${pluriel(f.nb_eleves, 'enfant')} - ${court(f.solde_cents)} dû (${court(f.total_regle_cents)} réglé)`
/** « 560 € » plutôt que « 560,00 € » quand il n'y a pas de centimes. */
const court = (c: number) => euros(c).replace(/,00(?=\s?€)/, '')
