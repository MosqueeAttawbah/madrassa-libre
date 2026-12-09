import { ShieldCheck } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { useAuth } from '../auth/AuthProvider'
import { Button } from '../components/ui/Button'
import { TextField } from '../components/ui/Field'
import { supabase } from '../lib/supabase'

/**
 * Double authentification obligatoire pour l'administration et le secrétariat (07/12/2026).
 * - 'enroler' : première fois, on relie une application d'authentification (QR code ou clé à saisir).
 * - 'verifier' : connexions suivantes, on saisit le code à 6 chiffres.
 * Tant que ce n'est pas fait, la base de données ne donne accès à rien (migration 42).
 */
export function DoubleAuthPage({ mode, onFait }: { mode: 'enroler' | 'verifier'; onFait: () => void }) {
  const { signOut } = useAuth()
  const [factorId, setFactorId] = useState<string | null>(null)
  const [qr, setQr] = useState<string | null>(null)
  const [cle, setCle] = useState<string | null>(null)
  const [uri, setUri] = useState<string | null>(null)
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)

  useEffect(() => {
    let annule = false
    void (async () => {
      const { data, error } = await supabase.auth.mfa.listFactors()
      if (error) return setErreur(error.message)
      if (mode === 'verifier') {
        const f = data.totp[0]
        if (!annule) setFactorId(f?.id ?? null)
        return
      }
      // Un enregistrement commencé puis abandonné bloquerait le suivant : on le retire
      for (const f of data.all.filter((x) => x.factor_type === 'totp' && x.status !== 'verified')) {
        await supabase.auth.mfa.unenroll({ factorId: f.id })
      }
      const r = await supabase.auth.mfa.enroll({ factorType: 'totp', friendlyName: `Madrassa ${new Date().toLocaleDateString('fr-FR')}` })
      if (annule) return
      if (r.error) return setErreur(r.error.message)
      setFactorId(r.data.id); setQr(r.data.totp.qr_code); setCle(r.data.totp.secret); setUri(r.data.totp.uri)
    })()
    return () => { annule = true }
  }, [mode])

  const submit = async (e: FormEvent) => {
    e.preventDefault(); setErreur(null)
    const c = code.replace(/\s/g, '')
    if (!/^\d{6}$/.test(c)) return setErreur('Le code contient 6 chiffres.')
    if (!factorId) return setErreur('Préparation en cours, réessayez dans un instant.')
    setBusy(true)
    const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId, code: c })
    setBusy(false)
    if (error) { setCode(''); return setErreur(/invalid|expired/i.test(error.message) ? 'Code incorrect ou expiré : saisissez le code affiché maintenant.' : error.message) }
    onFait()
  }

  return (
    <main className="grid min-h-dvh place-items-center bg-bg p-6">
      <form onSubmit={submit} className="w-full max-w-sm space-y-4 rounded-2xl bg-surface p-6 shadow-sm">
        <div className="flex items-center gap-2 text-primary"><ShieldCheck aria-hidden size={22} /><h1 className="text-xl font-bold">Double authentification</h1></div>
        {mode === 'enroler' ? (
          <>
            <p className="text-sm text-muted">
              Votre compte donne accès aux données des familles : il est protégé par un code qui change toutes les 30 secondes.
              Installez une application d'authentification (Google Authenticator, Microsoft Authenticator…), puis :
            </p>
            <ol className="list-decimal space-y-1 ps-5 text-sm">
              <li>dans l'application, appuyez sur « + » puis « Scanner un QR code » ;</li>
              <li>scannez le code ci-dessous (sur téléphone : touchez le lien sous le code, ou recopiez la clé) ;</li>
              <li>saisissez le code à 6 chiffres affiché par l'application.</li>
            </ol>
            {qr ? <img src={qr} alt="QR code à scanner avec l'application d'authentification" className="mx-auto h-48 w-48 rounded-lg bg-white p-2" />
              : !erreur && <p className="text-sm text-muted">Préparation…</p>}
            {uri && <a href={uri} className="block text-center text-sm font-medium text-primary underline">Ouvrir dans l'application d'authentification</a>}
            {cle && <p className="break-all rounded-lg bg-bg p-2 text-center font-mono text-xs" aria-label="Clé à saisir manuellement">{cle}</p>}
          </>
        ) : (
          <p className="text-sm text-muted">Saisissez le code à 6 chiffres affiché par votre application d'authentification (ligne « Madrassa »).</p>
        )}
        <TextField label="Code à 6 chiffres" inputMode="numeric" autoComplete="one-time-code" maxLength={7} required
          value={code} onChange={(e) => setCode(e.target.value)} />
        {erreur && <p role="alert" className="text-sm text-danger">{erreur}</p>}
        <Button type="submit" size="lg" block disabled={busy || !factorId}>{busy ? 'Vérification…' : 'Valider'}</Button>
        {mode === 'verifier' && <p className="text-xs text-muted">Téléphone perdu ou changé : demandez à l'administrateur de réinitialiser votre double authentification.</p>}
        <Button variant="ghost" block onClick={() => void signOut()}>Se déconnecter</Button>
      </form>
    </main>
  )
}
