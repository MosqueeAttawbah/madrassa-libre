import { useSyncExternalStore } from 'react'
import { api } from '../api'
import type { Creneau, RollCallInput } from '../types'

/**
 * File d'attente locale des appels non envoyés (salle sans réseau).
 * Rejouée automatiquement au retour du réseau ; l'interface affiche « Non synchronisé ».
 */
export interface QueuedRollCall { key: string; classId: string; date: string; creneau?: Creneau; records: RollCallInput[] }

const STORAGE_KEY = 'madrassa.rollcall.queue'
const listeners = new Set<() => void>()

function read(): QueuedRollCall[] {
  try { return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]') as QueuedRollCall[] } catch { return [] }
}
let snapshot = read()
function write(q: QueuedRollCall[]) {
  snapshot = q
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(q)) } catch { /* stockage indisponible */ }
  listeners.forEach((l) => l())
}

/** Ajoute (ou fusionne) un appel en attente pour cette classe, cette date et cette demi-journée. */
export function enqueue(classId: string, date: string, creneau: Creneau, records: RollCallInput[]) {
  const key = `${classId}|${date}|${creneau}`
  const existing = snapshot.find((q) => q.key === key)
  const merged = new Map((existing?.records ?? []).map((r) => [r.student_id, r]))
  for (const r of records) merged.set(r.student_id, r)
  write([...snapshot.filter((q) => q.key !== key), { key, classId, date, creneau, records: [...merged.values()] }])
}

let flushing = false
export async function flush(onSynced?: (q: QueuedRollCall) => void) {
  if (flushing || !navigator.onLine) return
  flushing = true
  try {
    for (const q of [...snapshot]) {
      try {
        await api.submitRollCall(q.classId, q.date, q.creneau ?? 'MATIN', q.records)
        write(snapshot.filter((x) => x.key !== q.key))
        onSynced?.(q)
      } catch {
        break // on réessaiera au prochain retour réseau
      }
    }
  } finally {
    flushing = false
  }
}

export function useRollCallQueue() {
  return useSyncExternalStore(
    (l) => { listeners.add(l); return () => listeners.delete(l) },
    () => snapshot,
  )
}

export function useOnline() {
  return useSyncExternalStore(
    (l) => {
      window.addEventListener('online', l); window.addEventListener('offline', l)
      return () => { window.removeEventListener('online', l); window.removeEventListener('offline', l) }
    },
    () => navigator.onLine,
  )
}
