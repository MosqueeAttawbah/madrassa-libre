import { useState } from 'react'
import { t } from '../../lib/i18n'
import { BottomSheet } from '../ui/BottomSheet'
import { Button } from '../ui/Button'
import { inputClass } from '../ui/Field'

const PRESETS = [5, 10, 15, 30]

/** Retard : choix rapide des minutes (5 / 10 / 15 / 30) ou saisie libre. */
export function LateSheet({ open, onOpenChange, studentName, onConfirm }: {
  open: boolean
  onOpenChange: (o: boolean) => void
  studentName: string
  onConfirm: (minutes: number | null) => void
}) {
  const [libre, setLibre] = useState('')
  const valider = (m: number | null) => { onConfirm(m); setLibre(''); onOpenChange(false) }
  const n = Number(libre)
  return (
    <BottomSheet open={open} onOpenChange={onOpenChange} title={t('teacher.lateTitle', { name: studentName })}>
      <div className="grid grid-cols-4 gap-2">
        {PRESETS.map((m) => (
          <Button key={m} variant="accent" size="lg" className="!px-1 whitespace-nowrap" onClick={() => valider(m)}>{t('teacher.lateMinutes', { n: m })}</Button>
        ))}
      </div>
      <form className="mt-4 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (n > 0) valider(Math.min(240, Math.round(n))) }}>
        <input inputMode="numeric" pattern="[0-9]*" value={libre} onChange={(e) => setLibre(e.target.value.replace(/\D/g, ''))}
          placeholder={t('teacher.lateOther')} aria-label={t('teacher.lateOther')} className={inputClass} />
        <Button type="submit" disabled={!(n > 0)}>OK</Button>
      </form>
      <Button variant="ghost" block className="mt-2" onClick={() => valider(null)}>{t('status.RETARD')} — sans durée</Button>
    </BottomSheet>
  )
}
