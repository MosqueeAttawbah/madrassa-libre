import { Capacitor } from '@capacitor/core'
import { Download, RefreshCw, Smartphone } from 'lucide-react'
import { useState } from 'react'
import { t } from '../../lib/i18n'
import { derniereVerification, verifierMiseAJour, VERSION_APPLI, type ResultatMaj } from '../../lib/native/update'
import { ANDROID_ID as PAQUET, LIEN_APK } from '../../lib/structure'
import { Button } from './Button'

// Site web seulement : ouvrir l'application Android si elle est installée (lien madrassa://, APK 1.7 et +),
// sinon la télécharger. Une fois l'appli publiée, VITE_PLAY_STORE_URL remplace le téléchargement direct.
const PLAY_STORE = import.meta.env.VITE_PLAY_STORE_URL as string | undefined


// Dans l'application : version en cours + mise à jour manuelle immédiate, avec l'erreur affichée en cas d'échec
function MiseAJourAppli({ className }: { className: string }) {
  const [busy, setBusy] = useState(false)
  const [res, setRes] = useState<ResultatMaj | null>(derniereVerification?.etat === 'erreur' ? derniereVerification : null)
  async function verifier() {
    setBusy(true); setRes(null)
    const r = await verifierMiseAJour(true)   // 'prete' : l'appli se recharge sur la nouvelle version
    setRes(r); setBusy(false)
  }
  return (
    <div className={`${className} space-y-2 rounded-3xl bg-surface p-4 text-center shadow-sm ring-1 ring-line`}>
      <p className="text-xs text-muted">{t('login.app.version', { version: VERSION_APPLI })}</p>
      <Button variant="secondary" block disabled={busy} onClick={() => void verifier()}>
        <RefreshCw aria-hidden size={16} className={busy ? 'animate-spin' : ''} />{busy ? t('login.app.checking') : t('login.app.check')}
      </Button>
      {res && (
        <p role="status" className={`text-xs ${res.etat === 'erreur' ? 'text-danger' : 'text-muted'}`}>
          {res.etat === 'a-jour' ? t('login.app.upToDate')
            : res.etat === 'prete' ? t('login.app.installing', { version: res.version })
            : t('login.app.updateError', { message: res.message })}
        </p>
      )}
    </div>
  )
}

export function AppAndroid({ className = 'mt-4' }: { className?: string }) {
  if (Capacitor.isNativePlatform()) return <MiseAJourAppli className={className} />
  const ua = navigator.userAgent
  if (/iPhone|iPad|iPod/i.test(ua)) return null
  const android = /Android/i.test(ua)
  const telecharger = PLAY_STORE || LIEN_APK
  // Chrome Android : ouvre l'appli si elle est installée, sinon suit browser_fallback_url
  const ouvrir = `intent://ouvrir#Intent;scheme=madrassa;package=${PAQUET};S.browser_fallback_url=${encodeURIComponent(telecharger)};end`

  return (
    <div className={`${className} space-y-2 rounded-3xl bg-surface p-4 text-center shadow-sm ring-1 ring-line`}>
      {android && (
        <a href={ouvrir} className="pressable flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 font-semibold text-primary-ink">
          <Smartphone aria-hidden size={18} />{t('login.app.open')}
        </a>
      )}
      <a href={telecharger} {...(PLAY_STORE ? { target: '_blank', rel: 'noopener' } : { download: 'Madrassa.apk' })}
        className="pressable flex min-h-11 w-full items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold text-primary hover:bg-primary-soft">
        <Download aria-hidden size={16} />{PLAY_STORE ? t('login.app.store') : t('login.app.download')}
      </a>
      {!PLAY_STORE && <p className="text-xs text-muted">{t('login.app.hint')}</p>}
    </div>
  )
}
