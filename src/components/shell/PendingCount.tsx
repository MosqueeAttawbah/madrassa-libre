import { usePendingChanges } from '../../lib/hooks/admin'
import { useVirementsAttendus } from '../../lib/hooks/finance'
import { useSession } from '../../lib/hooks/session'
import { useAccessRequests } from '../secretariat/DemandesAcces'
import { usePaiementsLibres } from '../secretariat/PaiementsLibres'
import { useEcarts } from '../../lib/hooks/schoolLife'

function Pastille({ n, className = '' }: { n: number; className?: string }) {
  if (!n) return null
  return (
    <span aria-label={`${n} en attente`}
      className={`grid h-5 min-w-5 place-items-center rounded-full bg-danger px-1 text-[11px] font-bold text-white ${className}`}>
      {n}
    </span>
  )
}

export function PendingCount({ className = '' }: { className?: string }) {
  const me = useSession()
  const { data } = usePendingChanges('pending')
  // Secrétariat et administrateur : les virements mensuels à confirmer comptent aussi
  const staff = me.role === 'admin' || me.role === 'secretariat'
  const { data: virements } = useVirementsAttendus(staff)
  const { data: acces } = useAccessRequests(staff)
  const { data: libres } = usePaiementsLibres(staff)
  return <Pastille n={(data?.length ?? 0) + (virements ?? []).filter((v) => !v.statut).length + (acces?.length ?? 0) + (libres?.length ?? 0)} className={className} />
}

/** Vie scolaire : écarts d'appel à traiter + demandes des professeurs en attente. */
export function SuiviCount({ className = '' }: { className?: string }) {
  const { data: demandes } = usePendingChanges('pending')
  const { data: ecarts } = useEcarts('A_TRAITER')
  const n = (ecarts?.length ?? 0) + (demandes ?? []).filter((d) => d.role_auteur === 'professeur').length
  return <Pastille n={n} className={className} />
}
