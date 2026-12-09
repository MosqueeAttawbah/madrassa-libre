import { genreClass } from '../../lib/genre'
import { t } from '../../lib/i18n'
import { haptic } from '../../lib/native/haptics'
import { Avatar } from '../ui/Badge'
import { Skeleton } from '../ui/States'
import { useSelectedChild } from './ChildContext'

/** Avatars des enfants en haut de l'écran ; un appui change l'enfant affiché sans rechargement. */
export function ChildSwitcher() {
  const { children, selected, select } = useSelectedChild()
  if (!children) return <div className="flex gap-4 px-4"><Skeleton className="h-16 w-14" /><Skeleton className="h-16 w-14" /></div>
  if (children.length < 2) return null
  return (
    <div role="tablist" aria-label={t('family.children')} className="flex gap-4 overflow-x-auto px-4 pb-2 lg:px-8">
      {children.map((c) => {
        const actif = c.id === selected?.id
        return (
          <button key={c.id} role="tab" aria-selected={actif} onClick={() => { haptic.select(); select(c.id) }}
            className="pressable flex min-w-14 flex-col items-center gap-1.5">
            <Avatar prenom={c.prenom} nom={c.nom} size={52} selected={actif} />
            <span className={`text-xs ${actif ? 'font-semibold' : ''} ${genreClass(c.genre) || (actif ? 'text-ink' : 'text-muted')}`}>{c.prenom}</span>
          </button>
        )
      })}
    </div>
  )
}
