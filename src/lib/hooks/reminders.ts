import useSWR, { useSWRConfig } from 'swr'
import { api } from '../api'
import type { ReminderRequest } from '../types'
import { useScope } from './session'

export const useReminderHistory = () => useSWR(['reminders', useScope()], () => api.listReminderHistory())

export function useSendReminders() {
  const { mutate } = useSWRConfig()
  return async (req: ReminderRequest) => {
    const r = await api.sendReminders(req)
    void mutate((k) => Array.isArray(k) && k[0] === 'reminders')
    return r
  }
}
