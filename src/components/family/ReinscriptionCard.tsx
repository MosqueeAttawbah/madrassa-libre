import { ClipboardList, UserPlus } from 'lucide-react'
import { useState } from 'react'
import { STATUT_INSCRIPTION } from '../../pages/InscriptionsPage'
import { formatCents, formatDate } from '../../lib/format'
import { useChildren } from '../../lib/hooks/family'
import { useCampagne, useInscriptionActions, useInscriptions, useNotice } from '../../lib/hooks/inscriptions'
import { NoticeRgpdValidation } from '../shared/NoticeRgpd'
import { useSession } from '../../lib/hooks/session'
import { Badge } from '../ui/Badge'
import { Button } from '../ui/Button'
import { SelectField, TextField } from '../ui/Field'
import { Card } from '../ui/PressableCard'
import { useToast } from '../ui/Toast'

/** Accueil famille : réinscription de chaque enfant et inscription d'un nouvel enfant, pendant la campagne. */
export function ReinscriptionCard() {
  const me = useSession()
  const toast = useToast()
  const { campagne } = useCampagne()
  const ouverte = !!campagne?.ouverte
  const { data: demandes } = useInscriptions(ouverte ? campagne!.annee_cible : null)
  const { data: enfants } = useChildren()
  const actions = useInscriptionActions()
  const { data: notice } = useNotice(ouverte ? me.family_id : null)
  const signee = !!notice?.a_jour
  const [busy, setBusy] = useState(false)
  const [ajout, setAjout] = useState(false)
  const [nouveau, setNouveau] = useState({ prenom: '', nom: '', date_naissance: '', genre: '' })
  if (!ouverte || !campagne || !me.family_id) return null

  const depasse = !!campagne.date_limite && campagne.date_limite < new Date().toISOString().slice(0, 10)
  const annee = campagne.annee_cible
  const faire = async (fn: () => Promise<unknown>, ok: string) => {
    setBusy(true)
    try { await fn(); toast.show(ok) } catch (e) { toast.show((e as Error).message, { tone: 'error' }) } finally { setBusy(false) }
  }
  const nouveaux = (demandes ?? []).filter((d) => d.type === 'NOUVELLE')

  return (
    <Card>
      <h2 className="mb-1 flex items-center gap-2 font-semibold"><ClipboardList aria-hidden size={18} className="text-primary" />Réinscription {annee}</h2>
      <p className="mb-3 text-sm text-muted">
        {depasse ? `La date limite (${formatDate(campagne.date_limite!)}) est passée : contactez le secrétariat.`
          : `Indiquez pour chaque enfant s'il continue l'an prochain${campagne.date_limite ? `, avant le ${formatDate(campagne.date_limite)}` : ''}.`}
      </p>
      {!depasse && <div className="mb-3"><NoticeRgpdValidation familyId={me.family_id} /></div>}
      <ul className="space-y-3">
        {(enfants ?? []).map((e) => {
          const d = demandes?.find((x) => x.student_id === e.id)
          return (
            <li key={e.id} className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="flex-1 font-medium">{e.prenom}</span>
                {d && <Badge tone={STATUT_INSCRIPTION[d.statut].tone}>{STATUT_INSCRIPTION[d.statut].label}</Badge>}
              </div>
              {d?.statut === 'LISTE_ATTENTE' && (
                <p className="rounded-lg bg-warning-soft p-2 text-sm text-warning">
                  {d.motif_attente}{d.montant_impaye != null ? ` : ${formatCents(Math.round(d.montant_impaye * 100))}` : ''}. Merci de régulariser auprès du secrétariat.
                </p>
              )}
              {!depasse && d?.statut !== 'REFUSEE' && (
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" variant={d && d.statut !== 'NON_REINSCRIT' ? 'secondary' : 'primary'} disabled={busy || !signee || (!!d && d.statut !== 'NON_REINSCRIT')}
                    onClick={() => void faire(() => actions.demander(annee, me.family_id!, e.id, true), `${e.prenom} : réinscription enregistrée.`)}>Réinscrire</Button>
                  <Button size="sm" variant="ghost" disabled={busy || d?.statut === 'NON_REINSCRIT'}
                    onClick={() => void faire(() => actions.demander(annee, me.family_id!, e.id, false), `${e.prenom} : non-réinscription enregistrée.`)}>Ne continue pas</Button>
                </div>
              )}
            </li>
          )
        })}
        {nouveaux.map((d) => (
          <li key={d.id} className="flex flex-wrap items-center gap-2">
            <span className="flex-1 font-medium">{d.eleve} <span className="text-xs text-muted">(nouvel enfant)</span></span>
            <Badge tone={STATUT_INSCRIPTION[d.statut].tone}>{STATUT_INSCRIPTION[d.statut].label}</Badge>
            {d.statut === 'LISTE_ATTENTE' && <p className="w-full text-sm text-warning">{d.motif_attente}{d.montant_impaye != null ? ` : ${formatCents(Math.round(d.montant_impaye * 100))}` : ''}</p>}
          </li>
        ))}
      </ul>
      {!depasse && (
        !ajout ? <Button className="mt-3" variant="ghost" size="sm" onClick={() => setAjout(true)}><UserPlus aria-hidden size={16} />Inscrire un nouvel enfant</Button> : (
          <div className="mt-3 grid gap-2 border-t border-line pt-3 sm:grid-cols-2">
            <TextField label="Prénom" value={nouveau.prenom} onChange={(e) => setNouveau({ ...nouveau, prenom: e.target.value })} />
            <TextField label="Nom" value={nouveau.nom || enfants?.[0]?.nom || ''} onChange={(e) => setNouveau({ ...nouveau, nom: e.target.value })} />
            <TextField label="Date de naissance" type="date" value={nouveau.date_naissance} onChange={(e) => setNouveau({ ...nouveau, date_naissance: e.target.value })} />
            <SelectField label="Fille ou garçon" value={nouveau.genre} onChange={(e) => setNouveau({ ...nouveau, genre: e.target.value })}>
              <option value="">—</option><option value="F">Fille</option><option value="M">Garçon</option>
            </SelectField>
            <div className="flex gap-2 sm:col-span-2">
              <Button size="sm" disabled={busy || !signee || !nouveau.prenom.trim() || !(nouveau.nom || enfants?.[0]?.nom)} onClick={() => void faire(async () => {
                await actions.demander(annee, me.family_id!, null, true, {
                  prenom: nouveau.prenom, nom: nouveau.nom || enfants?.[0]?.nom || '', date_naissance: nouveau.date_naissance || null, genre: (nouveau.genre || null) as 'F' | 'M' | null,
                })
                setNouveau({ prenom: '', nom: '', date_naissance: '', genre: '' }); setAjout(false)
              }, 'Demande d\'inscription envoyée au secrétariat.')}>Envoyer la demande</Button>
              <Button size="sm" variant="ghost" onClick={() => setAjout(false)}>Annuler</Button>
            </div>
          </div>
        )
      )}
    </Card>
  )
}
