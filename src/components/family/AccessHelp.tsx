import { ArrowLeft, Mail, Send } from 'lucide-react'
import { useState } from 'react'
import { api } from '../../lib/api'
import type { LienParente } from '../../lib/types'
import { Button } from '../ui/Button'
import { TextAreaField, TextField } from '../ui/Field'
import { Segmented } from '../ui/Segmented'

const LIENS: { value: LienParente; label: string }[] = [
  { value: 'PERE', label: 'Père' }, { value: 'MERE', label: 'Mère' }, { value: 'TUTEUR', label: 'Tuteur' }, { value: 'AUTRE', label: 'Autre' },
]

/**
 * Écran de connexion, sans compte : « Recevoir mes identifiants par e-mail » (adresse de la fiche d'inscription) ;
 * si ça ne marche pas, demande d'accès au secrétariat (nom, prénom, lien, enfants, e-mail, téléphone).
 */
export function AccessHelp({ onBack }: { onBack: () => void }) {
  const [etape, setEtape] = useState<'email' | 'envoye' | 'demande' | 'demandeEnvoyee'>('email')
  const [email, setEmail] = useState('')
  const [nom, setNom] = useState('')
  const [prenom, setPrenom] = useState('')
  const [lien, setLien] = useState<LienParente | ''>('')
  const [enfants, setEnfants] = useState('1')
  const [tel, setTel] = useState('')
  const [message, setMessage] = useState('')
  const [erreur, setErreur] = useState<string | null>(null)
  const [info, setInfo] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function recevoir() {
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())) return setErreur('Adresse e-mail invalide.')
    setBusy(true); setErreur(null)
    try {
      const r = await api.requestCredentials(email.trim())
      if (r === 'indisponible') { setInfo('L’envoi par e-mail n’est pas disponible pour le moment : envoyez-nous votre demande ci-dessous.'); setEtape('demande') }
      else setEtape('envoye')
    } catch (e) { setErreur((e as Error).message) } finally { setBusy(false) }
  }

  async function demander() {
    if (!nom.trim() || !prenom.trim()) return setErreur('Indiquez votre nom et votre prénom.')
    if (!lien) return setErreur('Précisez si vous êtes le père, la mère, le tuteur…')
    if (tel.replace(/\D/g, '').length < 9) return setErreur('Numéro de téléphone invalide.')
    if (email.trim() && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())) return setErreur('Adresse e-mail invalide.')
    setBusy(true); setErreur(null)
    try {
      await api.requestAccess({ nom: nom.trim(), prenom: prenom.trim(), lien, nb_enfants: Math.max(1, Number(enfants) || 1), email: email.trim(), telephone: tel.trim(), message: message.trim() })
      setEtape('demandeEnvoyee')
    } catch (e) { setErreur((e as Error).message) } finally { setBusy(false) }
  }

  return (
    <div className="space-y-4">
      <button type="button" onClick={onBack} className="flex min-h-11 items-center gap-1 text-sm font-medium text-primary">
        <ArrowLeft aria-hidden size={16} className="rtl:rotate-180" />Retour à la connexion
      </button>

      {etape === 'email' && (
        <>
          <h2 className="text-lg font-semibold">Recevoir mes identifiants</h2>
          <p className="text-sm text-muted">Indiquez l’adresse e-mail donnée lors de l’inscription : vous recevrez votre identifiant et un nouveau mot de passe.</p>
          <TextField label="Adresse e-mail" type="email" inputMode="email" autoComplete="email" autoCapitalize="none" value={email} onChange={(e) => setEmail(e.target.value)} />
          {erreur && <p role="alert" className="text-sm text-danger">{erreur}</p>}
          <Button size="lg" block disabled={busy} onClick={() => void recevoir()}><Mail aria-hidden size={18} />Recevoir mes identifiants</Button>
          <Button variant="ghost" block onClick={() => { setErreur(null); setInfo(null); setEtape('demande') }}>Pas d’e-mail ? Écrire au secrétariat</Button>
        </>
      )}

      {etape === 'envoye' && (
        <>
          <h2 className="text-lg font-semibold">Vérifiez votre messagerie</h2>
          <p className="rounded-2xl bg-success-soft p-3 text-sm text-success">
            Si cette adresse correspond à une fiche d’inscription, un e-mail avec votre identifiant et votre mot de passe vient d’être envoyé.
            Pensez à regarder dans les courriers indésirables (spams).
          </p>
          <Button block onClick={onBack}>Se connecter</Button>
          <Button variant="ghost" block onClick={() => setEtape('demande')}>Rien reçu ? Écrire au secrétariat</Button>
        </>
      )}

      {etape === 'demande' && (
        <>
          <h2 className="text-lg font-semibold">Demander mes identifiants</h2>
          {info && <p className="rounded-2xl bg-info-soft p-3 text-sm text-info">{info}</p>}
          <p className="text-sm text-muted">Le secrétariat vérifie votre inscription et vous prévient dès que vous pouvez vous connecter.</p>
          <div className="grid grid-cols-2 gap-2">
            <TextField label="Nom" autoComplete="family-name" value={nom} onChange={(e) => setNom(e.target.value)} />
            <TextField label="Prénom" autoComplete="given-name" value={prenom} onChange={(e) => setPrenom(e.target.value)} />
          </div>
          <Segmented label="Vous êtes" value={lien} onChange={setLien} options={LIENS} className="w-full" />
          <TextField label="Nombre d’enfants inscrits" type="number" min={1} max={15} inputMode="numeric" value={enfants} onChange={(e) => setEnfants(e.target.value)} />
          <TextField label="Téléphone" type="tel" inputMode="tel" autoComplete="tel" value={tel} onChange={(e) => setTel(e.target.value)} />
          <TextField label="Adresse e-mail" type="email" inputMode="email" autoComplete="email" autoCapitalize="none" value={email} onChange={(e) => setEmail(e.target.value)} />
          <TextAreaField label="Message (facultatif)" rows={2} maxLength={500} value={message} onChange={(e) => setMessage(e.target.value)} />
          {erreur && <p role="alert" className="text-sm text-danger">{erreur}</p>}
          <Button size="lg" block disabled={busy} onClick={() => void demander()}><Send aria-hidden size={18} />Envoyer ma demande</Button>
        </>
      )}

      {etape === 'demandeEnvoyee' && (
        <>
          <h2 className="text-lg font-semibold">Demande envoyée</h2>
          <p className="rounded-2xl bg-success-soft p-3 text-sm text-success">
            Merci ! Le secrétariat a reçu votre demande. Vous serez prévenu(e) par message dès que vous pourrez vous connecter.
          </p>
          <Button block onClick={onBack}>Retour à la connexion</Button>
        </>
      )}
    </div>
  )
}
