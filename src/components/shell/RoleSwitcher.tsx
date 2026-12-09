import { useNavigate } from 'react-router-dom'
import { useAuth } from '../../auth/AuthProvider'
import { ENABLE_ROLE_SWITCHER } from '../../lib/env'
import { t } from '../../lib/i18n'
import { DEMO_ACCOUNTS } from '../../lib/mocks/accounts'
import { useSession } from '../../lib/hooks/session'

/** Prototype uniquement : bascule entre les 4 rôles de démo (VITE_ENABLE_ROLE_SWITCHER=false pour masquer). */
export function RoleSwitcher() {
  const me = useSession()
  const { signInDemo } = useAuth()
  const navigate = useNavigate()
  if (!ENABLE_ROLE_SWITCHER) return null
  return (
    <div role="radiogroup" aria-label={t('roleSwitcher.label')}>
      <div className="mb-1 text-xs font-medium text-muted">{t('roleSwitcher.label')}</div>
      <div className="grid grid-cols-2 gap-1 rounded-2xl bg-surface-2 p-1">
        {DEMO_ACCOUNTS.map((a) => {
          const on = a.id === me.real_id
          return (
            <button key={a.id} type="button" role="radio" aria-checked={on}
              onClick={async () => { await signInDemo(a.id); navigate('/', { replace: true }) }}
              className={`pressable min-h-9 rounded-xl text-sm font-medium ${on ? 'bg-surface text-ink shadow-sm' : 'text-muted hover:text-ink'}`}>
              {a.short}
            </button>
          )
        })}
      </div>
    </div>
  )
}
