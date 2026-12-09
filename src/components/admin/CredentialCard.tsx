import { Copy, MessageCircle } from 'lucide-react'
import { channelHref } from '../../lib/messages'
import { t } from '../../lib/i18n'
import { Button } from '../ui/Button'
import { useToast } from '../ui/Toast'

export function credentialMessage(p: { prenom: string | null; identifiant: string; password: string; etablissement: string }) {
  return [
    `Assalamou alaykoum ${p.prenom ?? ''},`.trim(),
    '',
    `Votre accès à l'application ${p.etablissement} :`,
    `• Identifiant : ${p.identifiant}`,
    `• Mot de passe provisoire : ${p.password}`,
    '',
    "Gardez ce message pour vous. Barak Allahou fikoum.",
  ].join('\n')
}

/** Identifiants d'un compte créé : à transmettre une seule fois (copie ou WhatsApp). */
export function CredentialCard({ prenom, identifiant, password, telephone, etablissement }: {
  prenom: string | null; identifiant: string; password: string; telephone: string | null; etablissement: string
}) {
  const toast = useToast()
  const texte = credentialMessage({ prenom, identifiant, password, etablissement })
  return (
    <div className="space-y-4">
      <dl className="motif space-y-2 rounded-2xl bg-primary-soft p-4">
        <div><dt className="text-xs text-muted">{t('admin.accounts.login')}</dt><dd className="font-mono text-lg font-semibold break-all">{identifiant}</dd></div>
        <div><dt className="text-xs text-muted">{t('admin.forms.tempPassword')}</dt><dd className="font-mono text-lg font-semibold">{password}</dd></div>
      </dl>
      <p className="text-sm text-muted">{t('admin.accounts.onceWarning')}</p>
      <div className="grid grid-cols-2 gap-2">
        <Button variant="secondary" onClick={() => { void navigator.clipboard.writeText(texte); toast.show(t('common.copied')) }}>
          <Copy aria-hidden size={16} />{t('common.copy')}
        </Button>
        {telephone ? (
          <a href={channelHref('whatsapp', { tel: telephone, email: null }, '', texte) ?? '#'} target="_blank" rel="noreferrer"
            className="pressable inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-success px-4 text-sm font-semibold text-white">
            <MessageCircle aria-hidden size={16} />WhatsApp
          </a>
        ) : <span />}
      </div>
    </div>
  )
}
