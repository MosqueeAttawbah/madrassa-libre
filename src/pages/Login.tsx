import { ChevronRight } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { useAuth } from '../auth/AuthProvider'
import { AccessHelp } from '../components/family/AccessHelp'
import { AppAndroid } from '../components/ui/AppAndroid'
import { Button } from '../components/ui/Button'
import { TextField } from '../components/ui/Field'
import { USE_MOCKS } from '../lib/env'
import { t } from '../lib/i18n'
import { DEMO_ACCOUNTS } from '../lib/mocks/accounts'
import { identifiantVersEmail } from '../lib/identifiant'
import { configManquante, supabase } from '../lib/supabase'

function Hero() {
  return (
    <div className="motif bg-primary px-6 pt-[calc(3rem+env(safe-area-inset-top))] pb-10 text-center text-primary-ink">
      <img src="/icon.svg" alt="" className="mx-auto h-20 w-20 rounded-3xl ring-4 ring-white/15" />
      <h1 className="mt-4 text-2xl font-bold">{t('app.name')}</h1>
    </div>
  )
}

export default function Login() {
  const { signInDemo } = useAuth()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [magic, setMagic] = useState(false)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [aide, setAide] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true); setMessage(null)
    const { error } = magic
      ? await supabase.auth.signInWithOtp({ email, options: { emailRedirectTo: window.location.origin, shouldCreateUser: false } })
      : await supabase.auth.signInWithPassword({ email: identifiantVersEmail(email), password: password.trim() })
    setBusy(false)
    if (error) setMessage({ ok: false, text: error.message === 'Invalid login credentials' ? t('login.invalid') : error.message })
    else if (magic) setMessage({ ok: true, text: t('login.magicSent') })
  }

  return (
    <main className="min-h-dvh bg-bg">
      <Hero />
      <div className="mx-auto -mt-6 max-w-sm px-4 pb-10">
        <div className="rounded-3xl bg-surface p-6 shadow-lg ring-1 ring-line">
          {aide ? <AccessHelp onBack={() => setAide(false)} /> : USE_MOCKS ? (
            <div className="space-y-2">
              <p className="mb-3 text-center text-sm text-muted">Mode démo : choisissez un profil.</p>
              {DEMO_ACCOUNTS.map((a) => (
                <button key={a.id} onClick={() => void signInDemo(a.id)}
                  className="pressable flex min-h-14 w-full items-center justify-between rounded-2xl bg-surface-2 px-4 text-start font-medium hover:bg-primary-soft">
                  {a.label}<ChevronRight aria-hidden size={18} className="text-muted rtl:rotate-180" />
                </button>
              ))}
              <Button variant="ghost" block onClick={() => setAide(true)}>Identifiants oubliés ou première connexion ?</Button>
            </div>
          ) : (
            <form onSubmit={submit} className="space-y-4">
              {configManquante && <p role="alert" className="rounded-xl bg-danger-soft p-3 text-sm text-danger">{t('login.noConfig')}</p>}
              <TextField label={magic ? t('login.email') : t('login.identifier')} type={magic ? 'email' : 'text'} required autoComplete="username" autoCapitalize="none" inputMode={magic ? 'email' : 'text'}
                value={email} onChange={(e) => setEmail(e.target.value)} />
              {!magic && (
                <TextField label={t('login.password')} type="password" required autoComplete="current-password"
                  value={password} onChange={(e) => setPassword(e.target.value)} />
              )}
              <Button type="submit" size="lg" block disabled={busy}>{magic ? t('login.magic') : t('login.submit')}</Button>
              {magic && (
                <Button variant="ghost" block onClick={() => { setMagic(false); setMessage(null) }}>{t('login.usePassword')}</Button>
              )}
              <Button variant="secondary" block onClick={() => { setAide(true); setMessage(null) }}>Identifiants oubliés ou première connexion ?</Button>
              {message && <p role="status" className={`text-center text-sm ${message.ok ? 'text-success' : 'text-danger'}`}>{message.text}</p>}
            </form>
          )}
        </div>
        {!USE_MOCKS && <AppAndroid />}
      </div>
    </main>
  )
}
