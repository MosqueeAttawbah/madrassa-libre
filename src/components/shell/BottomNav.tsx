import { NavLink } from 'react-router-dom'
import { t } from '../../lib/i18n'
import { useSession } from '../../lib/hooks/session'
import { haptic } from '../../lib/native/haptics'
import { navItems } from './nav'
import { PendingCount, SuiviCount } from './PendingCount'

export function BottomNav() {
  const me = useSession()
  return (
    <nav aria-label="Navigation principale"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface/95 pb-safe backdrop-blur lg:hidden">
      <ul className="mx-auto flex max-w-lg">
        {navItems(me).map((item) => (
          <li key={item.to} className="flex-1">
            <NavLink to={item.to} onClick={haptic.select}
              className={({ isActive }) => `pressable relative flex min-h-16 flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${
                isActive ? 'text-primary' : 'text-muted'}`}>
              {({ isActive }) => (
                <>
                  <span className={`relative grid h-8 w-14 place-items-center rounded-full transition-colors duration-200 ${isActive ? 'bg-primary-soft' : ''}`}>
                    <item.icon aria-hidden size={22} strokeWidth={isActive ? 2.4 : 2} />
                    {item.badge === 'pending' && <PendingCount className="absolute -end-0.5 -top-1" />}
                    {item.badge === 'suivi' && <SuiviCount className="absolute -end-0.5 -top-1" />}
                  </span>
                  {t(item.label)}
                </>
              )}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  )
}
