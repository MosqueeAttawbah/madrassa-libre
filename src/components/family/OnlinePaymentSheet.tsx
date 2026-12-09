import { Browser } from '@capacitor/browser'
import { Capacitor } from '@capacitor/core'
import { CreditCard, ExternalLink, PiggyBank, ShieldCheck } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import {
  bornesDateSuivante, calculerEcheancier, dateSuivanteParDefaut, MAX_MOIS, type DemandeEcheancier, type ModeMontant,
} from '../../lib/echeancier'
import { formatCents, formatDate, parseAmountToCents } from '../../lib/format'
import { useParametres } from '../../lib/hooks/session'
import { t } from '../../lib/i18n'
import { BottomSheet } from '../ui/BottomSheet'
import { Button } from '../ui/Button'
import { inputClass } from '../ui/Field'
import { Segmented } from '../ui/Segmented'
import type { FournisseurEnLigne } from '../../lib/types'

const euros = (c: number) => (c / 100).toFixed(2).replace('.', ',')
// Formulaire de paiement fixe de l'association (29/10 : secours quand le paiement intégré échoue) : onglet sécurisé sur Android,
// nouvel onglet sur le web. Le paiement revient dans l'appli « à rattacher » (webhook), le secrétariat confirme la famille.
// Lien réglé par l'administrateur (Administration → Structure) ; sans lien, pas de bouton.
const ouvrirFormulaire = (url: string) => Capacitor.isNativePlatform() ? void Browser.open({ url }) : void window.open(url, '_blank', 'noopener')

/**
 * Paiement en ligne : montant total OU par mois, durée 1 à 12 mois, date de la 2e échéance au choix.
 * Montant libre (29/10 : plus de plafond), le solde dû est seulement proposé par défaut. L'aperçu utilise le même calcul que le serveur, qui le refait et le valide avant tout paiement.
 */
export function OnlinePaymentSheet({ open, onOpenChange, soldeCents, onPay }: {
  open: boolean
  onOpenChange: (o: boolean) => void
  soldeCents: number
  onPay: (demande: DemandeEcheancier, fournisseur: FournisseurEnLigne) => Promise<void>
}) {
  const reglages = useParametres().data
  const lienPaiement = reglages?.lien_paiement
  // Moyens proposés par l'école (Administration → Structure) ; HelloAsso par défaut si le réglage est absent
  const fournisseurs: FournisseurEnLigne[] = [
    ...(reglages?.paiement_helloasso !== false ? ['helloasso' as const] : []), ...(reglages?.paiement_paypal ? ['paypal' as const] : []),
  ]
  const [fournisseur, setFournisseur] = useState<FournisseurEnLigne>(fournisseurs[0] ?? 'helloasso')
  const paypal = fournisseur === 'paypal'
  const [mode, setMode] = useState<ModeMontant>('total')
  const [saisie, setSaisie] = useState(euros(soldeCents))
  const [mois, setMois] = useState(1)
  const [dateSuivante, setDateSuivante] = useState(dateSuivanteParDefaut())
  const [erreur, setErreur] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  // À chaque ouverture : valeurs par défaut à jour (le solde peut être chargé après le montage)
  useEffect(() => {
    if (!open) return
    setMode('total'); setSaisie(euros(soldeCents)); setMois(1); setDateSuivante(dateSuivanteParDefaut()); setErreur(null); setBusy(false)
    setFournisseur(fournisseurs[0] ?? 'helloasso')
  }, [open, soldeCents]) // eslint-disable-line react-hooks/exhaustive-deps

  // Changer de mode garde un montant cohérent : total ↔ mensualité arrondie à l'euro supérieur
  function changerMode(m: ModeMontant) {
    const c = parseAmountToCents(saisie)
    if (Number.isFinite(c)) setSaisie(euros(m === 'mensuel' ? Math.ceil(c / mois / 100) * 100 : c * mois))
    setMode(m)
  }
  function changerMois(n: number) {
    setMois(n)
    if (mode === 'mensuel') setSaisie(euros(Math.ceil(soldeCents / n / 100) * 100))   // mensualité ronde qui couvre le solde
  }

  const demande: DemandeEcheancier = { mode, montant_cents: parseAmountToCents(saisie), nb_mois: mois, date_suivante: mois > 1 ? dateSuivante : undefined }
  const calcul = useMemo(() => {
    try { return { plan: calculerEcheancier(demande, soldeCents), erreur: null } }
    catch (e) { return { plan: null, erreur: (e as Error).message } }
  }, [demande.mode, demande.montant_cents, demande.nb_mois, demande.date_suivante, soldeCents]) // eslint-disable-line react-hooks/exhaustive-deps
  const bornes = bornesDateSuivante()

  async function payer() {
    setBusy(true); setErreur(null)
    try { await onPay(paypal ? { ...demande, nb_mois: 1, date_suivante: undefined } : demande, fournisseur) } catch (e) { setErreur((e as Error).message); setBusy(false) }
  }

  return (
    <BottomSheet open={open} onOpenChange={onOpenChange} title={t('online.title')}
      description={t('online.remainingFree', { amount: formatCents(soldeCents) })}>
      <div className="space-y-4">
        {fournisseurs.length > 1 && (
          <Segmented label={t('online.provider')} value={fournisseur} onChange={(f) => { setFournisseur(f); if (f === 'paypal') { setMois(1); setMode('total') } }} className="w-full" options={[
            { value: 'helloasso', label: t('online.providerHelloasso') }, { value: 'paypal', label: t('online.providerPaypal') },
          ]} />
        )}
        {!paypal && <Segmented label={t('online.modeLabel')} value={mode} onChange={changerMode} className="w-full" options={[
          { value: 'total', label: t('online.modeTotal') }, { value: 'mensuel', label: t('online.modeMonthly') },
        ]} />}

        <div className={`grid items-end gap-3 ${paypal ? '' : 'grid-cols-[1fr_auto]'}`}>
          <label className="block text-sm font-medium">{mode === 'total' ? t('online.amount') : t('online.perMonth')}
            <div className="mt-1 flex items-center gap-2">
              <input value={saisie} onChange={(e) => setSaisie(e.target.value)} inputMode="decimal" aria-invalid={!!calcul.erreur}
                className={`${inputClass} text-xl font-bold tabular-nums`} />
              <span className="text-muted">€</span>
            </div>
          </label>
          {!paypal && <label className="block text-sm font-medium">{t('online.duration')}
            <select value={mois} onChange={(e) => changerMois(Number(e.target.value))} className={`${inputClass} mt-1 w-32`}>
              {Array.from({ length: MAX_MOIS }, (_, i) => i + 1).map((k) => (
                <option key={k} value={k}>{k === 1 ? t('online.once') : t('online.months', { n: k })}</option>
              ))}
            </select>
          </label>}
        </div>

        {mois > 1 && (
          <label className="block text-sm font-medium">{t('online.secondDate')}
            <input type="date" value={dateSuivante} min={bornes.min} max={bornes.max} onChange={(e) => setDateSuivante(e.target.value)}
              className={`${inputClass} mt-1`} />
            <span className="mt-1 block text-xs font-normal text-muted">{t('online.secondDateHint')}</span>
          </label>
        )}

        {calcul.erreur && <p role="alert" className="text-sm text-danger">{calcul.erreur}</p>}

        {calcul.plan && mois > 1 && (
          <div className="rounded-xl ring-1 ring-line">
            <div className="flex justify-between border-b border-line px-3 py-2 text-xs font-semibold text-muted">
              <span>{t('online.schedule')}</span><span>{t('online.total')} {formatCents(calcul.plan.total_cents)}</span>
            </div>
            <ul className="max-h-48 divide-y divide-line overflow-y-auto text-sm">
              {calcul.plan.echeances.map((e, i) => (
                <li key={e.date} className="flex justify-between px-3 py-1.5">
                  <span>{i === 0 ? t('online.today') : formatDate(e.date)}</span>
                  <span className="font-semibold tabular-nums">{formatCents(e.montant_cents)}</span>
                </li>
              ))}
            </ul>
            <p className="border-t border-line px-3 py-2 text-xs text-muted">{t('online.termsInfo')}</p>
          </div>
        )}
        {calcul.plan && calcul.plan.total_cents > soldeCents && (
          <p className="text-xs text-muted">{t('online.overpay', { amount: formatCents(calcul.plan.total_cents - soldeCents) })}</p>
        )}

        <p className="flex gap-2 rounded-xl bg-surface-2 p-3 text-xs text-muted">
          <ShieldCheck aria-hidden size={16} className="mt-0.5 shrink-0 text-success" />{t(paypal ? 'online.paypalInfo' : 'online.info')}
        </p>
        {/* Contribution volontaire proposée par HelloAsso : comment la mettre à 0 € (captures annotées, 29/10) */}
        {!paypal && <details open className="rounded-xl bg-success-soft p-3 text-sm ring-1 ring-success/30">
          <summary className="flex cursor-pointer items-center gap-2 font-semibold">
            <PiggyBank aria-hidden size={18} className="shrink-0 text-success" />{t('online.feesTitle')}
          </summary>
          <p className="mt-2 text-muted">{t('online.feesIntro')}</p>
          <ol className="mt-3 space-y-3">
            <li>
              <p><b>1.</b> {t('online.feesStep1')}</p>
              <img src="/aide/frais-helloasso-1.webp" alt={t('online.feesAlt1')} width={600} height={340} loading="lazy" className="mt-1 w-full rounded-lg ring-1 ring-line" />
            </li>
            <li>
              <p><b>2.</b> {t('online.feesStep2')} <b>3.</b> {t('online.feesStep3')}</p>
              <img src="/aide/frais-helloasso-2.webp" alt={t('online.feesAlt2')} width={600} height={667} loading="lazy" className="mt-1 w-full rounded-lg ring-1 ring-line" />
            </li>
            <li><p><b>4.</b> {t('online.feesStep4')}</p></li>
          </ol>
        </details>}

        {erreur && <p role="alert" className="text-sm text-danger">{erreur}</p>}
        <Button size="lg" block disabled={!calcul.plan || busy} onClick={() => void payer()}>
          <CreditCard aria-hidden size={18} />
          {busy ? t(paypal ? 'online.redirectingPaypal' : 'online.redirecting') : calcul.plan
            ? t('online.pay', { amount: mois > 1 ? `${formatCents(calcul.plan.echeances[0]!.montant_cents)} (1/${mois})` : formatCents(calcul.plan.total_cents) })
            : t('online.pay', { amount: '' })}
        </Button>
        {lienPaiement && (
          <div className={`space-y-2 rounded-xl p-3 ${erreur ? 'bg-warning-soft ring-1 ring-warning' : 'bg-surface-2'}`}>
            <p className="text-xs text-muted">{erreur ? t('online.formAfterError') : t('online.formInfo')}</p>
            <Button variant="secondary" block onClick={() => ouvrirFormulaire(lienPaiement)}>
              <ExternalLink aria-hidden size={16} />{t('online.formCta')}
            </Button>
          </div>
        )}
      </div>
    </BottomSheet>
  )
}
