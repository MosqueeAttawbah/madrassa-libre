import { ClipboardList, Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { formatDate, todayIso } from '../../lib/format'
import { useSession } from '../../lib/hooks/session'
import { useIncidents } from '../../lib/hooks/vieEleve'
import type { CategorieIncident } from '../../lib/types'
import { Badge } from '../ui/Badge'
import { Button } from '../ui/Button'
import { SelectField, TextAreaField, TextField } from '../ui/Field'
import { useToast } from '../ui/Toast'

export const CATEGORIES: Record<CategorieIncident, string> = {
  COMPORTEMENT: 'Comportement', TRAVAIL: 'Travail / devoirs', RETARD_ABSENCE: 'Retards / absences', MATERIEL: 'Matériel', AUTRE: 'Autre',
}

/** Incidents de l'élève sur l'année (professeurs et personnel ; jamais visibles des familles). */
export function IncidentsSection({ studentId, classId }: { studentId: string; classId?: string | null }) {
  const me = useSession()
  const inc = useIncidents(studentId)
  const toast = useToast()
  const [form, setForm] = useState(false)
  const [v, setV] = useState({ date: todayIso(), categorie: 'COMPORTEMENT' as CategorieIncident, description: '', suite: '' })
  const [envoi, setEnvoi] = useState(false)
  const liste = inc.data ?? []
  return (
    <section className="space-y-2 rounded-2xl bg-surface-2 p-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-1.5 text-sm font-semibold"><ClipboardList aria-hidden size={16} />Incidents de l’année{liste.length ? ` (${liste.length})` : ''}</h3>
        {!form && !me.impersonating && (
          <Button size="sm" variant="secondary" onClick={() => setForm(true)}><Plus aria-hidden size={16} />Signaler</Button>
        )}
      </div>
      {form && (
        <form className="space-y-2" onSubmit={async (e) => {
          e.preventDefault(); setEnvoi(true)
          try {
            await inc.ajouter({ student_id: studentId, class_id: classId ?? null, date_incident: v.date, categorie: v.categorie,
              description: v.description.trim(), suite: v.suite.trim() || null })
            toast.show('Incident enregistré.'); setForm(false); setV({ ...v, description: '', suite: '' })
          } catch (err) { toast.show((err as Error).message, { tone: 'error' }) } finally { setEnvoi(false) }
        }}>
          <div className="grid grid-cols-2 gap-2">
            <TextField label="Date" type="date" max={todayIso()} value={v.date} onChange={(e) => setV({ ...v, date: e.target.value })} />
            <SelectField label="Type" value={v.categorie} onChange={(e) => setV({ ...v, categorie: e.target.value as CategorieIncident })}>
              {Object.entries(CATEGORIES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </SelectField>
          </div>
          <TextAreaField label="Ce qui s’est passé" rows={2} maxLength={1000} value={v.description} onChange={(e) => setV({ ...v, description: e.target.value })} />
          <TextField label="Suite donnée (facultatif)" placeholder="Parents prévenus, punition…" maxLength={500} value={v.suite} onChange={(e) => setV({ ...v, suite: e.target.value })} />
          <div className="grid grid-cols-2 gap-2">
            <Button variant="ghost" onClick={() => setForm(false)}>Annuler</Button>
            <Button type="submit" disabled={envoi || v.description.trim().length < 3}>Enregistrer</Button>
          </div>
        </form>
      )}
      {inc.data && liste.length === 0 && !form && <p className="text-sm text-muted">Aucun incident.</p>}
      <ul className="space-y-2">
        {liste.map((i) => (
          <li key={i.id} className="rounded-xl bg-surface p-2.5 text-sm ring-1 ring-line">
            <div className="flex items-start gap-2">
              <span className="flex-1">
                <span className="text-muted">{formatDate(i.date_incident)}</span> <Badge tone="warning">{CATEGORIES[i.categorie]}</Badge>
                <span className="mt-1 block break-words">{i.description}</span>
                {i.suite && <span className="block text-muted">Suite : {i.suite}</span>}
                {i.saisi_nom && <span className="block text-xs text-muted">Signalé par {i.saisi_nom}</span>}
              </span>
              {i.saisi_par === me.real_id && !me.impersonating && (
                <button type="button" aria-label="Supprimer l’incident" className="pressable rounded-lg p-1.5 text-muted"
                  onClick={async () => {
                    if (!window.confirm('Supprimer cet incident ?')) return
                    try { await inc.supprimer(i.id) } catch (err) { toast.show((err as Error).message, { tone: 'error' }) }
                  }}><Trash2 aria-hidden size={16} /></button>
              )}
            </div>
          </li>
        ))}
      </ul>
    </section>
  )
}
