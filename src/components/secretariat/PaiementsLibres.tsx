import { Check, CreditCard, X } from 'lucide-react'
import { useState } from 'react'
import useSWR, { useSWRConfig } from 'swr'
import { api } from '../../lib/api'
import { formatCents, formatDate } from '../../lib/format'
import { useFamilyBalances, useStudentsLite } from '../../lib/hooks/finance'
import { useSession } from '../../lib/hooks/session'
import type { PaiementLibre } from '../../lib/types'
import { Button } from '../ui/Button'
import { useToast } from '../ui/Toast'
import { FamilyPicker } from './FamilyPicker'

export const usePaiementsLibres = (enabled = true) => useSWR(enabled ? ['paiements-libres'] : null, () => api.listPaiementsLibres())

function Ligne({ p }: { p: PaiementLibre }) {
  const me = useSession()
  const toast = useToast()
  const { mutate } = useSWRConfig()
  const balances = useFamilyBalances()
  const eleves = useStudentsLite()
  const [familyId, setFamilyId] = useState(p.family_suggeree ?? '')
  const [busy, setBusy] = useState(false)
  const famille = balances.data?.find((f) => f.family_id === familyId)

  async function decider(f: string | null) {
    if (!f && !window.confirm('Ce paiement ne concerne pas la madrassa ? Il sera écarté sans être enregistré.')) return
    setBusy(true)
    try {
      const r = await api.rattacherPaiementLibre(p.id, f)
      await mutate((k) => Array.isArray(k) && ['paiements-libres', 'payments', 'balances'].includes(k[0] as string))
      toast.show(f ? `Paiement de ${formatCents(p.montant_cents)} enregistré pour ${famille ? `${famille.nom_famille.toUpperCase()} ${famille.resp1_prenom}` : ''} — reçu ${r.reference}` : 'Paiement écarté.',
        { tone: f ? 'success' : 'info' })
    } catch (e) { toast.show((e as Error).message, { tone: 'error' }) } finally { setBusy(false) }
  }

  return (
    <li className="space-y-2 p-3">
      <div>
        <span className="block font-semibold">{p.payeur} · {formatCents(p.montant_cents)}</span>
        <span className="block text-sm text-muted">Payé le {formatDate(p.date_paiement)}{p.email && ` · ${p.email}`}</span>
        {p.details && <span className="block text-sm italic text-muted">{p.details}</span>}
      </div>
      <FamilyPicker families={balances.data ?? []} students={eleves.data ?? []} value={familyId} onChange={setFamilyId} />
      {famille && p.family_suggeree === familyId && <p className="text-xs text-muted">Famille proposée d’après le téléphone, le nom de l’enfant, l’e-mail ou le nom du payeur : vérifiez avant de valider.</p>}
      <div className="flex justify-end gap-2">
        <Button variant="secondary" size="sm" disabled={busy || me.impersonating} onClick={() => void decider(null)}><X aria-hidden size={16} />Écarter</Button>
        <Button size="sm" disabled={busy || !familyId || me.impersonating} onClick={() => void decider(familyId)}><Check aria-hidden size={16} />Valider</Button>
      </div>
    </li>
  )
}

/** Validation : paiements arrivés par le lien HelloAsso fixe ; il suffit de confirmer la famille. */
export function PaiementsLibres() {
  const liste = usePaiementsLibres().data ?? []
  if (!liste.length) return null
  return (
    <section className="space-y-2">
      <h2 className="flex items-center gap-2 font-semibold"><CreditCard aria-hidden size={18} className="text-primary" />Paiements HelloAsso à valider</h2>
      <p className="text-sm text-muted">Reçus par le lien de paiement des relances. Vérifiez la famille, puis validez : le paiement est enregistré.</p>
      <ul className="divide-y divide-line overflow-hidden rounded-2xl bg-surface ring-1 ring-line">
        {liste.map((p) => <Ligne key={p.id} p={p} />)}
      </ul>
    </section>
  )
}
