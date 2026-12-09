import { KeyRound } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { useAuth } from '../auth/AuthProvider'
import { Button } from '../components/ui/Button'
import { TextField } from '../components/ui/Field'
import { supabase } from '../lib/supabase'

/** Première connexion : la personne choisit son propre mot de passe avant d'accéder à l'appli. */
export function ChangerMdpPage({ onFait }: { onFait: () => void }) {
  const { me, signOut } = useAuth()
  const [mdp, setMdp] = useState('')
  const [mdp2, setMdp2] = useState('')
  const [busy, setBusy] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)

  const submit = async (e: FormEvent) => {
    e.preventDefault(); setErreur(null)
    const p = mdp.trim()
    if (p.length < 10) return setErreur('10 caractères minimum.')
    if (p !== mdp2.trim()) return setErreur('Les deux mots de passe ne sont pas identiques.')
    setBusy(true)
    const { error } = await supabase.auth.updateUser({ password: p })
    if (error) { setBusy(false); return setErreur(/different|same/i.test(error.message) ? 'Choisissez un mot de passe différent du mot de passe provisoire.' : error.message) }
    await supabase.rpc('mdp_modifie')
    setBusy(false); onFait()
  }

  return (
    <main className="grid min-h-dvh place-items-center bg-bg p-6">
      <form onSubmit={submit} className="w-full max-w-sm space-y-4 rounded-2xl bg-surface p-6 shadow-sm">
        <div className="flex items-center gap-2 text-primary"><KeyRound aria-hidden size={22} /><h1 className="text-xl font-bold">Choisissez votre mot de passe</h1></div>
        <p className="text-sm text-muted">Bienvenue {`${me?.prenom ?? ''} ${me?.nom ?? ''}`.trim()} ! Pour votre première connexion, remplacez le mot de passe provisoire par le vôtre (10 caractères minimum).</p>
        <TextField label="Nouveau mot de passe" type="password" required autoComplete="new-password" value={mdp} onChange={(e) => setMdp(e.target.value)} />
        <TextField label="Confirmer le mot de passe" type="password" required autoComplete="new-password" value={mdp2} onChange={(e) => setMdp2(e.target.value)} />
        {erreur && <p role="alert" className="text-sm text-danger">{erreur}</p>}
        <Button type="submit" size="lg" block disabled={busy}>{busy ? 'Enregistrement…' : 'Enregistrer'}</Button>
        <Button variant="ghost" block onClick={() => void signOut()}>Se déconnecter</Button>
      </form>
    </main>
  )
}
