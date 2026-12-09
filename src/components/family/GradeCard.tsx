import { formatDate } from '../../lib/format'
import { t } from '../../lib/i18n'
import type { Grade } from '../../lib/types'
import { Card } from '../ui/PressableCard'

/** Moyenne pondérée par coefficient, ramenée sur 20. */
export function moyenne(grades: Grade[]): number | null {
  const notees = grades.filter((g) => g.note !== null)
  const poids = notees.reduce((a, g) => a + g.coefficient, 0)
  if (!poids) return null
  return notees.reduce((a, g) => a + (g.note! / g.bareme) * 20 * g.coefficient, 0) / poids
}
export const fmtNote = (n: number) => n.toFixed(1).replace('.', ',')

const ton = (n: number) => (n >= 14 ? 'text-success' : n >= 10 ? 'text-ink' : 'text-danger')

export function GradeCard({ matiere, grades }: { matiere: string; grades: Grade[] }) {
  const m = moyenne(grades)
  return (
    <Card className="space-y-3">
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="font-semibold">{matiere}</h3>
        {m !== null && <span className={`text-lg font-bold tabular-nums ${ton(m)}`}>{fmtNote(m)}<span className="text-sm font-normal text-muted">/20</span></span>}
      </div>
      <ul className="divide-y divide-line">
        {grades.map((g) => (
          <li key={g.id} className="py-2">
            <div className="flex items-baseline justify-between gap-2 text-sm">
              <span>{g.intitule ?? g.matiere} <span className="text-muted">· {formatDate(g.date)}{g.coefficient !== 1 && ` · coef. ${g.coefficient}`}</span></span>
              <span className="font-semibold tabular-nums">
                {g.note !== null ? `${fmtNote(g.note)}/${g.bareme}` : g.absent ? 'Absent(e)' : g.palier ? t(`grades.acquired.${g.palier}`) : 'Non noté'}
              </span>
            </div>
            {g.appreciation && <p className="mt-1 text-sm text-muted italic">« {g.appreciation} »</p>}
          </li>
        ))}
      </ul>
    </Card>
  )
}
