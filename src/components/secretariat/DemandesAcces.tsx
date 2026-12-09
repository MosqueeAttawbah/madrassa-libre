import { Check, KeyRound, Mail, MessageCircle, MessageSquare, UserRoundPlus, X } from 'lucide-react'
import { useState } from 'react'
import useSWR, { useSWRConfig } from 'swr'
import { api } from '../../lib/api'
import { fromNow } from '../../lib/format'
import { useFamilyBalances, useStudentsLite } from '../../lib/hooks/finance'
import { useParametres, useSession } from '../../lib/hooks/session'
import { emailVersIdentifiant, motDePasseProvisoire } from '../../lib/identifiant'
import { APP_URL, channelHref } from '../../lib/messages'
import { NOM_APPLI, signature } from '../../lib/structure'
import type { DemandeAcces } from '../../lib/types'
import { BottomSheet } from '../ui/BottomSheet'
import { Button } from '../ui/Button'
import { useToast } from '../ui/Toast'
import { FamilyPicker } from './FamilyPicker'

const LIEN = { PERE: 'père', MERE: 'mère', TUTEUR: 'tuteur', AUTRE: 'autre' } as const
const APP = APP_URL

export const useAccessRequests = (enabled = true) => useSWR(enabled ? ['access-requests'] : null, () => api.listAccessRequests())

function messageAcces(d: DemandeAcces, identifiant: string, mdp: string, nom: string) {
  return [
    `Assalamou alaykoum ${d.prenom},`,
    '',
    `Votre accès à l’application ${nom} est prêt :`,
    `Identifiant : ${identifiant}`,
    `Mot de passe : ${mdp}`,
    '',
    `Application : ${APP}`,
    '',
    'Barak Allahou fikoum.',
    signature(nom),
  ].join('\n')
}

/** Validation : demandes d'accès envoyées sans compte. Le secrétariat rattache la famille, crée ou renouvelle l'accès, puis prévient. */
export function DemandesAcces() {
  const me = useSession()
  const nomEcole = useParametres().data?.nom_etablissement || NOM_APPLI
  const toast = useToast()
  const { mutate } = useSWRConfig()
  const demandes = useAccessRequests()
  const balances = useFamilyBalances()
  const eleves = useStudentsLite()
  const [d, setD] = useState<DemandeAcces | null>(null)
  const [familyId, setFamilyId] = useState('')
  const [acces, setAcces] = useState<{ identifiant: string; mdp: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)
  const liste = demandes.data ?? []
  if (!liste.length && !d) return null   // la feuille reste ouverte pour afficher l'accès créé

  const recharger = () => mutate((k) => Array.isArray(k) && k[0] === 'access-requests')
  const famille = balances.data?.find((f) => f.family_id === familyId)

  async function creerAcces() {
    if (!d || !famille) return
    setBusy(true); setErreur(null)
    try {
      const mdp = motDePasseProvisoire()
      const comptes = await api.listFamilyAccounts(famille.family_id)
      let identifiant: string | null = null
      if (comptes.length) {
        // La famille a déjà un compte : nouveau mot de passe provisoire
        const id = await api.resetPassword(comptes[0]!.id, mdp)
        identifiant = emailVersIdentifiant(id ?? comptes[0]!.email)
      } else {
        const ident = d.email || d.telephone
        const [r] = await api.createAccounts([{ identifiant: ident, password: mdp, role: 'famille', nom: d.nom, prenom: d.prenom, telephone: d.telephone, family_id: famille.family_id }])
        if (!r?.ok) throw new Error(`Création impossible : ${r?.error ?? 'erreur inconnue'}`)
        identifiant = d.email ? d.email : d.telephone
      }
      // L'adresse donnée complète la fiche si elle n'en avait pas (pour « Recevoir mes identifiants par e-mail »)
      if (d.email && !famille.email_principal) await api.setFamilyEmail(famille.family_id, d.email).catch(() => undefined)
      await api.resolveAccessRequest(d.id, 'TRAITEE', famille.family_id)
      setAcces({ identifiant: identifiant ?? '', mdp })
      void recharger()
    } catch (e) { setErreur((e as Error).message) } finally { setBusy(false) }
  }

  async function rejeter(x: DemandeAcces) {
    if (!window.confirm(`Classer la demande de ${x.prenom} ${x.nom} sans suite ?`)) return
    try { await api.resolveAccessRequest(x.id, 'REJETEE'); void recharger(); toast.show('Demande classée sans suite.', { tone: 'info' }) }
    catch (e) { toast.show((e as Error).message, { tone: 'error' }) }
  }

  const fermer = () => { setD(null); setAcces(null); setFamilyId(''); setErreur(null) }
  const texte = d && acces ? messageAcces(d, acces.identifiant, acces.mdp, nomEcole) : ''
  const liens = d && acces ? [
    { label: 'WhatsApp', icon: MessageCircle, href: channelHref('whatsapp', { tel: d.telephone, email: d.email }, '', texte) },
    { label: 'SMS', icon: MessageSquare, href: channelHref('sms', { tel: d.telephone, email: d.email }, '', texte) },
    { label: 'E-mail', icon: Mail, href: d.email ? channelHref('email', { tel: d.telephone, email: d.email }, `Vos identifiants — ${nomEcole}`, texte) : null },
  ].filter((l) => l.href) : []

  return (
    <section className="space-y-2">
      <h2 className="flex items-center gap-2 font-semibold"><UserRoundPlus aria-hidden size={18} className="text-primary" />Demandes d’accès des familles</h2>
      <p className="text-sm text-muted">Envoyées depuis l’écran de connexion par des parents qui n’arrivent pas à se connecter.</p>
      <ul className="divide-y divide-line overflow-hidden rounded-2xl bg-surface ring-1 ring-line">
        {liste.map((x) => (
          <li key={x.id} className="space-y-2 p-3">
            <span className="block min-w-0">
              <span className="block font-semibold">{x.nom} {x.prenom} <span className="font-normal text-muted">({LIEN[x.lien]})</span></span>
              <span className="block text-sm text-muted">{x.nb_enfants} enfant{x.nb_enfants > 1 ? 's' : ''} · {x.telephone}{x.email && ` · ${x.email}`} · {fromNow(x.cree_le)}</span>
              {x.message && <span className="block text-sm italic text-muted">« {x.message} »</span>}
            </span>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" size="sm" disabled={me.impersonating} onClick={() => void rejeter(x)}><X aria-hidden size={16} />Sans suite</Button>
              <Button size="sm" disabled={me.impersonating} onClick={() => { setD(x); setAcces(null); setFamilyId('') }}><KeyRound aria-hidden size={16} />Donner l’accès</Button>
            </div>
          </li>
        ))}
      </ul>

      <BottomSheet open={!!d} onOpenChange={(o) => !o && fermer()} title="Donner l’accès" description={d ? `${d.nom} ${d.prenom} · ${d.telephone}` : undefined}>
        {d && !acces && (
          <div className="space-y-3">
            <p className="text-sm text-muted">Retrouvez la famille (nom, prénom d’un enfant, téléphone). Si elle a déjà un compte, un nouveau mot de passe est créé ; sinon le compte est créé.</p>
            <FamilyPicker families={balances.data ?? []} students={eleves.data ?? []} value={familyId} onChange={setFamilyId} />
            {famille && <p className="text-sm">Famille <b>{famille.nom_famille}</b>{famille.code_famille && ` · ${famille.code_famille}`} · {famille.nb_eleves} enfant(s) inscrit(s)</p>}
            {erreur && <p role="alert" className="text-sm text-danger">{erreur}</p>}
            <Button size="lg" block disabled={!famille || busy} onClick={() => void creerAcces()}><KeyRound aria-hidden size={18} />Créer l’accès</Button>
          </div>
        )}
        {d && acces && (
          <div className="space-y-3">
            <div className="rounded-2xl bg-success-soft p-3 text-sm text-success">
              <p className="flex items-center gap-1 font-semibold"><Check aria-hidden size={16} />Accès prêt — prévenez la famille</p>
              <p className="mt-1 text-ink">Identifiant : <b className="font-mono">{acces.identifiant}</b><br />Mot de passe : <b className="font-mono">{acces.mdp}</b></p>
            </div>
            <div className="grid gap-2">
              {liens.map((l) => (
                <a key={l.label} href={l.href!} target="_blank" rel="noreferrer"
                  className="pressable flex min-h-12 items-center gap-3 rounded-xl bg-surface-2 px-3 font-medium hover:bg-primary-soft">
                  <l.icon aria-hidden size={18} className="text-primary" />Envoyer par {l.label}
                </a>
              ))}
            </div>
            <Button variant="ghost" block onClick={fermer}>Terminé</Button>
          </div>
        )}
      </BottomSheet>
    </section>
  )
}
