import { useEffect, useState } from 'react'
import { Button } from '../components/ui/Button'
import { api } from '../lib/api'
import { formatCents, formatDate } from '../lib/format'
import { t } from '../lib/i18n'
import type { DemandeSuppressionVue } from '../lib/types'

const STATUTS: Record<DemandeSuppressionVue['statut'], string> = {
  EN_ATTENTE: 'En attente des validations', VALIDEE: 'Suppression validée : le paiement est marqué supprimé.',
  REFUSEE: 'Suppression refusée : le paiement est conservé.', ABANDONNEE: 'Demande abandonnée.', EXPIREE: 'Lien expiré (7 jours).',
}

/** Page ouverte depuis l'e-mail de validation (sans connexion) : rien ne se passe sans un clic. */
export default function ValiderSuppressionPage() {
  const jeton = new URLSearchParams(window.location.search).get('t') ?? ''
  const [d, setD] = useState<DemandeSuppressionVue | null>(null)
  const [erreur, setErreur] = useState('')
  const [envoi, setEnvoi] = useState(false)
  const charger = () => api.viewDeletionRequest(jeton).then(setD).catch((e: Error) => setErreur(e.message))
  useEffect(() => { void charger() }, [])   // eslint-disable-line react-hooks/exhaustive-deps

  async function decider(valide: boolean) {
    if (!valide && !window.confirm('Refuser la suppression ? La demande sera close et le paiement conservé.')) return
    setEnvoi(true)
    try { await api.decideDeletionRequest(jeton, valide); await charger() }
    catch (e) { setErreur((e as Error).message) }
    finally { setEnvoi(false) }
  }

  return (
    <main className="motif grid min-h-dvh place-items-center bg-bg p-4">
      <div className="w-full max-w-md space-y-4 rounded-2xl bg-surface p-5 shadow ring-1 ring-line">
        <header className="flex items-center gap-3 border-b border-line pb-3">
          <img src="/icon.svg" alt="" className="h-10 w-10" />
          <h1 className="font-bold text-primary">Suppression d’un paiement</h1>
        </header>
        {erreur && <p className="rounded-lg bg-danger-soft p-3 text-sm text-danger">{erreur}</p>}
        {!d && !erreur && <p className="text-sm text-muted">Chargement…</p>}
        {d && (
          <>
            <p className="text-sm">Assalamou alaykoum <b>{d.valideur}</b>, <b>{d.demandeur ?? '?'}</b> a demandé le {formatDate(d.cree_le)} la suppression de :</p>
            <dl className="grid grid-cols-2 gap-y-1.5 rounded-xl bg-bg p-3 text-sm">
              <dt className="text-muted">Famille</dt><dd className="text-end font-medium">{d.famille}{d.code_famille ? ` (${d.code_famille})` : ''}</dd>
              <dt className="text-muted">Montant</dt><dd className="text-end font-bold">{formatCents(Math.round(d.montant * 100))}</dd>
              <dt className="text-muted">Date</dt><dd className="text-end">{formatDate(d.date_paiement)}</dd>
              <dt className="text-muted">Mode</dt><dd className="text-end">{t(`payments.methods.${d.mode_paiement}`)}</dd>
              <dt className="text-muted">Reçu</dt><dd className="text-end font-mono text-xs">{d.reference_recu}</dd>
              <dt className="text-muted">Reçu par</dt><dd className="text-end">{d.encaisse_par_nom}</dd>
            </dl>
            <p className="text-sm">Motif : <b>{d.motif}</b></p>
            <ul className="text-sm">
              {d.validations.map((v) => (
                <li key={v.nom}>{v.nom} : {v.decision === 'VALIDE' ? '✓ validé' : v.decision === 'REFUSE' ? '✗ refusé' : 'en attente'}{v.le ? ` (${formatDate(v.le)})` : ''}</li>
              ))}
            </ul>
            <p className="rounded-lg bg-info-soft p-2 text-sm text-info">{STATUTS[d.statut]}</p>
            {d.statut === 'EN_ATTENTE' && !d.ma_decision && (
              <div className="grid grid-cols-2 gap-2">
                <Button variant="secondary" disabled={envoi} onClick={() => void decider(false)}>Refuser</Button>
                <Button variant="danger" disabled={envoi} onClick={() => void decider(true)}>Valider la suppression</Button>
              </div>
            )}
            {d.ma_decision && d.statut === 'EN_ATTENTE' && <p className="text-sm text-muted">Votre réponse est enregistrée. Il manque encore une validation.</p>}
            <p className="text-xs text-muted">Le paiement supprimé reste visible (barré) avec tout son historique.</p>
          </>
        )}
      </div>
    </main>
  )
}
