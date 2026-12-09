import { Check, Landmark, Plus, X } from 'lucide-react'
import { useState } from 'react'
import { formatCents, formatDate, todayIso } from '../../lib/format'
import { useVirementActions, useVirements, useVirementsAttendus } from '../../lib/hooks/finance'
import { useSession } from '../../lib/hooks/session'
import type { VirementAttendu } from '../../lib/types'
import { Badge } from '../ui/Badge'
import { BottomSheet } from '../ui/BottomSheet'
import { Button } from '../ui/Button'
import { TextField } from '../ui/Field'
import { Card } from '../ui/PressableCard'
import { ListSkeleton } from '../ui/States'
import { useToast } from '../ui/Toast'

const versCents = (v: string) => Math.round(Number(v.replace(',', '.').replace(/[^\d.]/g, '')) * 100)

/** Fiche famille : virement(s) mensuel(s) de la famille — montant et jour du mois. */
export function VirementsFamille({ familyId }: { familyId: string }) {
  const me = useSession()
  const toast = useToast()
  const virements = useVirements(familyId)
  const { save, stop } = useVirementActions()
  const [ouvert, setOuvert] = useState(false)
  const [montant, setMontant] = useState('')
  const [jour, setJour] = useState('5')
  const [debut, setDebut] = useState(todayIso())
  const [titulaire, setTitulaire] = useState('')
  const [erreur, setErreur] = useState<string | null>(null)
  const actifs = (virements.data ?? []).filter((v) => v.actif)

  async function enregistrer() {
    const c = versCents(montant); const j = Number(jour)
    if (!c || c <= 0) return setErreur('Montant invalide.')
    if (!Number.isInteger(j) || j < 1 || j > 31) return setErreur('Le jour doit être compris entre 1 et 31.')
    try {
      await save({ family_id: familyId, montant_cents: c, jour: j, date_debut: debut || todayIso(), titulaire: titulaire || null, note: null })
      setOuvert(false); toast.show('Virement mensuel enregistré : il apparaîtra chaque mois dans « Virements à valider ».')
    } catch (e) { setErreur((e as Error).message) }
  }

  return (
    <Card className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 font-semibold"><Landmark aria-hidden size={18} className="text-primary" />Virement mensuel</h2>
        {!me.impersonating && (
          <Button variant="ghost" size="sm" onClick={() => { setMontant(''); setJour('5'); setDebut(todayIso()); setTitulaire(''); setErreur(null); setOuvert(true) }}>
            <Plus aria-hidden size={16} />Ajouter
          </Button>
        )}
      </div>
      {virements.isLoading && !virements.data ? <ListSkeleton rows={1} height="h-10" />
        : actifs.length === 0 ? <p className="text-sm text-muted">Aucun virement mensuel. Ajoutez-le si la famille a mis en place un virement permanent.</p>
        : (
          <ul className="divide-y divide-line">
            {actifs.map((v) => (
              <li key={v.id} className="flex items-center gap-3 py-2">
                <span className="min-w-0 flex-1 text-sm">
                  <span className="block font-semibold">{formatCents(v.montant_cents)} le {v.jour} de chaque mois</span>
                  <span className="block text-xs text-muted">Depuis le {formatDate(v.date_debut)}{v.titulaire && ` · ${v.titulaire}`}</span>
                </span>
                {!me.impersonating && (
                  <Button variant="ghost" size="sm" onClick={async () => {
                    if (!window.confirm('Arrêter ce virement mensuel ? Les mois passés restent à valider.')) return
                    try { await stop(v.id); toast.show('Virement mensuel arrêté.', { tone: 'info' }) } catch (e) { toast.show((e as Error).message, { tone: 'error' }) }
                  }}>Arrêter</Button>
                )}
              </li>
            ))}
          </ul>
        )}

      <BottomSheet open={ouvert} onOpenChange={setOuvert} title="Virement mensuel" description="Chaque mois, le virement attendu sera à confirmer avant d’être enregistré.">
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2">
            <TextField label="Montant (€)" inputMode="decimal" value={montant} onChange={(e) => setMontant(e.target.value)} placeholder="55" />
            <TextField label="Jour du virement" type="number" min={1} max={31} inputMode="numeric" value={jour} onChange={(e) => setJour(e.target.value)} />
          </div>
          <TextField label="Premier virement à partir du" type="date" value={debut} onChange={(e) => setDebut(e.target.value)} />
          <TextField label="Nom sur le relevé (facultatif)" value={titulaire} onChange={(e) => setTitulaire(e.target.value)} placeholder="M. ou Mme …" />
          {erreur && <p role="alert" className="text-sm text-danger">{erreur}</p>}
          <Button size="lg" block onClick={() => void enregistrer()}>Enregistrer</Button>
        </div>
      </BottomSheet>
    </Card>
  )
}

/** « Valider les virements automatiques » : chaque virement attendu est confirmé sur le relevé avant d'être enregistré. */
/** « NOM Prénom » du responsable 1 (demande de l'association, 23/11). */
const nomPrenom = (v: { nom_famille: string; resp1_prenom: string | null }) => `${v.nom_famille.toUpperCase()} ${v.resp1_prenom ?? ''}`.trim()

export function VirementsAValider() {
  const me = useSession()
  const toast = useToast()
  const attendus = useVirementsAttendus()
  const { valider } = useVirementActions()
  const [ajuste, setAjuste] = useState<VirementAttendu | null>(null)
  const [montant, setMontant] = useState('')
  const [date, setDate] = useState('')
  const [enCours, setEnCours] = useState<string | null>(null)
  const liste = attendus.data ?? []
  if (!liste.length) return null

  async function decider(v: VirementAttendu, recu: boolean, montantCents?: number, d?: string) {
    setEnCours(`${v.virement_id}${v.echeance}`)
    try {
      const r = await valider(v.virement_id, v.echeance, recu, montantCents, d)
      toast.show(recu ? `Virement de ${nomPrenom(v)} enregistré — reçu ${r.reference}` : `Virement de ${nomPrenom(v)} noté non reçu.`, { tone: recu ? 'success' : 'info' })
      setAjuste(null)
    } catch (e) { toast.show((e as Error).message, { tone: 'error' }) } finally { setEnCours(null) }
  }

  return (
    <section className="space-y-2">
      <h2 className="flex items-center gap-2 font-semibold"><Landmark aria-hidden size={18} className="text-primary" />Virements automatiques à valider
        {liste.some((v) => !v.statut) && <Badge tone="warning">{liste.filter((v) => !v.statut).length}</Badge>}</h2>
      <p className="text-sm text-muted">Vérifiez sur le relevé bancaire que chaque virement est bien arrivé avant de l’enregistrer.</p>
      <ul className="divide-y divide-line overflow-hidden rounded-2xl bg-surface ring-1 ring-line">
        {liste.map((v) => {
          const cle = `${v.virement_id}${v.echeance}`
          return (
            <li key={cle} className="flex flex-wrap items-center gap-2 p-3">
              <button type="button" disabled={me.impersonating} onClick={() => { setAjuste(v); setMontant(String(v.montant_cents / 100).replace('.', ',')); setDate(v.echeance) }}
                className="min-w-0 flex-1 text-start">
                <span className="block font-semibold">{nomPrenom(v)}{v.code_famille && <span className="ms-1.5 font-mono text-xs text-muted">{v.code_famille}</span>}</span>
                <span className="block text-sm text-muted">
                  {formatCents(v.montant_cents)} attendu le {formatDate(v.echeance)}{v.titulaire && ` · ${v.titulaire}`}
                </span>
                {v.statut === 'NON_RECU' && <Badge tone="danger" className="mt-1">Signalé non reçu</Badge>}
              </button>
              <div className="flex gap-2">
                {!v.statut && (
                  <Button variant="secondary" size="sm" disabled={me.impersonating || enCours === cle} onClick={() => void decider(v, false)}>
                    <X aria-hidden size={16} />Non reçu
                  </Button>
                )}
                <Button size="sm" disabled={me.impersonating || enCours === cle} onClick={() => void decider(v, true)}>
                  <Check aria-hidden size={16} />Reçu
                </Button>
              </div>
            </li>
          )
        })}
      </ul>
      <BottomSheet open={!!ajuste} onOpenChange={(o) => !o && setAjuste(null)} title="Virement reçu"
        description={ajuste ? `${nomPrenom(ajuste)} · attendu le ${formatDate(ajuste.echeance)}` : undefined}>
        {ajuste && (
          <div className="space-y-3">
            <p className="text-sm text-muted">Corrigez le montant ou la date si le virement reçu est différent.</p>
            <div className="grid grid-cols-2 gap-2">
              <TextField label="Montant reçu (€)" inputMode="decimal" value={montant} onChange={(e) => setMontant(e.target.value)} />
              <TextField label="Reçu le" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            </div>
            <Button size="lg" block disabled={!versCents(montant)} onClick={() => void decider(ajuste, true, versCents(montant), date || undefined)}>
              <Check aria-hidden size={18} />Enregistrer le paiement
            </Button>
          </div>
        )}
      </BottomSheet>
    </section>
  )
}
