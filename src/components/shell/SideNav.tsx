import { LogOut } from 'lucide-react'
import { NavLink } from 'react-router-dom'
import { useAuth } from '../../auth/AuthProvider'
import { t } from '../../lib/i18n'
import { libelleRole } from '../../lib/roles'
import { useSession } from '../../lib/hooks/session'
import { Avatar } from '../ui/Badge'
import { ADMIN_EXTRA, ADMIN_MANAGEMENT, navItems, type NavItem } from './nav'
import { PendingCount, SuiviCount } from './PendingCount'
import { RoleSwitcher } from './RoleSwitcher'

function Item({ item }: { item: NavItem }) {
  return (
    <NavLink to={item.to}
      className={({ isActive }) => `flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm font-medium transition-colors duration-150 ${
        isActive ? 'bg-primary text-primary-ink' : 'text-ink hover:bg-surface-2'}`}>
      <item.icon aria-hidden size={18} />
      <span className="flex-1">{t(item.label)}</span>
      {item.badge === 'pending' && <PendingCount />}
      {item.badge === 'suivi' && <SuiviCount />}
    </NavLink>
  )
}

export function SideNav() {
  const me = useSession()
  const { signOut } = useAuth()
  return (
    <aside className="fixed inset-y-0 start-0 z-30 hidden w-64 flex-col border-e border-line bg-surface lg:flex"
      style={{ top: 'var(--top-inset)' }}>
      <div className="motif flex items-center gap-3 border-b border-line px-5 py-5">
        <img src="/icon.svg" alt="" className="h-9 w-9" />
        <span className="text-lg font-bold text-primary">{t('app.name')}</span>
      </div>
      <nav aria-label="Navigation principale" className="flex-1 space-y-1 overflow-y-auto p-3">
        {navItems(me).map((i) => <Item key={i.to} item={i} />)}
        {me.role === 'admin' && (
          <>
            <div className="px-3 pt-4 pb-1 text-xs font-semibold tracking-wide text-muted uppercase">{t('nav.administration')}</div>
            {ADMIN_MANAGEMENT.map((i) => <Item key={i.to} item={i} />)}
            <div className="px-3 pt-4 pb-1 text-xs font-semibold tracking-wide text-muted uppercase">{t('roles.secretariat')}</div>
            {ADMIN_EXTRA.map((i) => <Item key={i.to} item={i} />)}
          </>
        )}
      </nav>
      <div className="space-y-3 border-t border-line p-4">
        <RoleSwitcher />
        <div className="flex items-center gap-3">
          <Avatar prenom={me.prenom} nom={me.nom} size={36} />
          <div className="min-w-0 flex-1">
            <div className="break-words text-sm font-semibold">{me.prenom} {me.nom}</div>
            <div className="text-xs text-muted">{libelleRole(me)}</div>
          </div>
          <button onClick={() => void signOut()} aria-label={t('common.signOut')} title={t('common.signOut')}
            className="grid h-11 w-11 place-items-center rounded-xl text-muted hover:bg-surface-2 hover:text-ink">
            <LogOut aria-hidden size={18} />
          </button>
        </div>
      </div>
    </aside>
  )
}
