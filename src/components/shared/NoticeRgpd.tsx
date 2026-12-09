import { FileSignature, ShieldCheck } from 'lucide-react'
import { useState } from 'react'
import { formatDate } from '../../lib/format'
import { useInscriptionActions, useNotice } from '../../lib/hooks/inscriptions'
import type { NoticeStatut } from '../../lib/types'
import { Badge } from '../ui/Badge'
import { Button } from '../ui/Button'
import { useToast } from '../ui/Toast'

const MODE = { APPLI: 'validée dans l\'application', PAPIER: 'signée sur papier', HELLOASSO: 'acceptée sur HelloAsso' } as const

/** Pastille pour le secrétariat (fiche famille) : notice validée, quand, comment, santé. */
export function NoticeBadge({ notice }: { notice: NoticeStatut | null | undefined }) {
  if (!notice) return null
  if (!notice.mode) return <Badge tone="warning"><FileSignature aria-hidden size={12} />Notice RGPD non validée</Badge>
  return (
    <Badge tone={notice.a_jour ? 'success' : 'warning'}>
      <ShieldCheck aria-hidden size={12} />
      Notice {MODE[notice.mode]} le {formatDate(notice.cree_le!)}{notice.a_jour ? '' : ' (ancienne version)'} · santé : {notice.sante_ok ? 'oui' : 'non'}
    </Badge>
  )
}

/**
 * Validation de la notice (signature électronique simple) : case obligatoire + case santé facultative.
 * papier = saisie par le secrétariat / la direction d'une notice signée sur papier.
 */
export function NoticeRgpdValidation({ familyId, papier = false }: { familyId: string; papier?: boolean }) {
  const { data: notice } = useNotice(familyId)
  const { accepterNotice } = useInscriptionActions()
  const toast = useToast()
  const [lu, setLu] = useState(false)
  const [sante, setSante] = useState(false)
  const [busy, setBusy] = useState(false)
  if (!notice || notice.a_jour) return null

  const valider = async () => {
    setBusy(true)
    try { await accepterNotice(familyId, sante); toast.show(papier ? 'Notice papier enregistrée.' : 'Merci, votre validation est enregistrée.') }
    catch (e) { toast.show((e as Error).message, { tone: 'error' }) }
    finally { setBusy(false) }
  }

  return (
    <div className="space-y-2 rounded-xl bg-info-soft p-3 text-sm">
      <p className="flex items-center gap-2 font-semibold text-info"><ShieldCheck aria-hidden size={16} />Protection des données personnelles</p>
      {papier ? <p>Avant de saisir une inscription, indiquez que la famille a signé la notice papier.</p> : (
        <p>
          L'association enregistre l'identité et les coordonnées de la famille, la scolarité des enfants et les paiements, hébergés en France.
          Votre enfant est visible de ses professeurs, qui ont aussi vos coordonnées pour vous joindre. Aucune donnée bancaire n'est enregistrée.{' '}
          <a href="/confidentialite.html" target="_blank" rel="noopener" className="font-medium text-primary underline">Lire la notice complète</a>
        </p>
      )}
      <label className="flex items-start gap-2">
        <input type="checkbox" className="mt-1 h-5 w-5 shrink-0 accent-primary" checked={lu} onChange={(e) => setLu(e.target.checked)} />
        <span>{papier ? 'La famille a signé la notice sur la protection des données (obligatoire)' : 'J\'ai pris connaissance de la notice sur la protection des données (obligatoire)'}</span>
      </label>
      <label className="flex items-start gap-2">
        <input type="checkbox" className="mt-1 h-5 w-5 shrink-0 accent-primary" checked={sante} onChange={(e) => setSante(e.target.checked)} />
        <span>{papier ? 'Elle accepte' : 'J\'accepte'} que les informations de santé utiles à la sécurité de l'enfant (allergie, traitement…) soient partagées avec ses professeurs (facultatif)</span>
      </label>
      <Button size="sm" disabled={!lu || busy} onClick={() => void valider()}>{papier ? 'Enregistrer la notice signée' : 'Valider'}</Button>
      {notice.version && <p className="text-xs text-muted">La notice a été mise à jour depuis votre dernière validation.</p>}
    </div>
  )
}
