import { ChevronRight, ClipboardList } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useCampagne } from '../../lib/hooks/inscriptions'
import { useSession } from '../../lib/hooks/session'

/** Accès à la rubrique « Inscriptions » (la barre du bas est déjà pleine) : visible dès qu'une campagne existe, toujours pour l'admin. */
export function InscriptionsLien({ className = 'mx-4 mt-2 lg:mx-8' }: { className?: string }) {
  const me = useSession()
  const { campagne, cible } = useCampagne()
  if (!campagne && me.role !== 'admin') return null
  return (
    <Link to="/inscriptions" className={`pressable flex items-center gap-3 rounded-2xl bg-primary-soft p-3 text-primary ${className}`}>
      <ClipboardList aria-hidden className="shrink-0" size={20} />
      <span className="flex-1 text-sm font-medium">
        Inscriptions {campagne?.annee_cible ?? cible} : {campagne ? (campagne.ouverte ? 'en ligne' : 'fermées') : 'à mettre en ligne'}
      </span>
      <ChevronRight aria-hidden className="rtl:rotate-180" size={18} />
    </Link>
  )
}
