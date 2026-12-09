import { Eye } from 'lucide-react'
import { useAuth } from '../../auth/AuthProvider'
import { formatTime } from '../../lib/format'
import { t } from '../../lib/i18n'
import { libelleRole } from '../../lib/roles'
import { useSession } from '../../lib/hooks/session'

/** Bandeau permanent du mode test : toujours visible, au-dessus de tout. */
export function ImpersonationBanner() {
  const me = useSession()
  const { stopImpersonation } = useAuth()
  return (
    <div role="status" className="fixed inset-x-0 top-0 z-[55] bg-accent pt-safe text-[#3b2a06]">
      <div className="flex h-11 items-center gap-2 px-3 text-sm font-medium">
        <Eye aria-hidden size={18} className="shrink-0" />
        <span className="min-w-0 flex-1 break-words text-xs leading-tight sm:text-sm">
          {t('impersonation.banner', { name: `${me.prenom ?? ''} ${me.nom}`.trim(), role: libelleRole(me) })}
          {me.expires_at && <span className="hidden sm:inline"> — {t('impersonation.until', { time: formatTime(me.expires_at) })}</span>}
        </span>
        <button onClick={() => void stopImpersonation()}
          className="pressable min-h-9 shrink-0 rounded-full bg-[#3b2a06] px-4 font-semibold text-white">
          {t('impersonation.quit')}
        </button>
      </div>
    </div>
  )
}
