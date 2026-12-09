import { format, subDays } from 'date-fns'
import useSWR from 'swr'
import { api } from '../api'
import { useParametres, useScope, useSession } from './session'

const familyIdOf = (me: ReturnType<typeof useSession>) => me.family_id ?? ''

export function useMyFamily() {
  const me = useSession()
  return useSWR(me.family_id ? ['family', me.family_id] : null, () => api.getFamily(familyIdOf(me)))
}

export function useChildren() {
  const me = useSession()
  return useSWR(me.family_id ? ['children', me.family_id] : null, () => api.getFamilyStudents(familyIdOf(me)))
}

export function useChildrenAttendance(days = 180) {
  const since = format(subDays(new Date(), days), 'yyyy-MM-dd')
  return useSWR(['children-attendance', useScope(), since], () => api.getChildrenAttendance(since))
}

export function useChildrenGrades() {
  return useSWR(['children-grades', useScope()], () => api.getChildrenGrades())
}

export function useMyBalance() {
  const me = useSession()
  return useSWR(me.family_id ? ['balance', me.family_id] : null, () => api.getFamilyBalance(familyIdOf(me)))
}

export function useMyPayments() {
  const me = useSession()
  const { data: p } = useParametres()
  return useSWR(me.family_id && p ? ['payments', me.family_id, p.annee_courante] : null,
    () => api.listPayments({ familyId: familyIdOf(me), annee: p!.annee_courante }))
}
