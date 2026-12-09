import { useEffect, useState } from 'react'
import type { Classe, Groupe, ProfEquipe } from '../../lib/types'
import { Segmented } from '../ui/Segmented'
import { BottomSheet } from '../ui/BottomSheet'
import { Button } from '../ui/Button'
import { SelectField, TextField } from '../ui/Field'

/** Directeur, adjoints : nom de la classe et professeur principal, enregistrés tout de suite. */
export function ClassEditSheet({ classe, teachers, open, onOpenChange, onSubmit }: {
  classe: Classe | undefined
  teachers: ProfEquipe[]
  open: boolean
  onOpenChange: (o: boolean) => void
  onSubmit: (nom: string, teacherId: string | null, groupe: Groupe | null) => Promise<void>
}) {
  const [nom, setNom] = useState('')
  const [prof, setProf] = useState('')
  const [groupe, setGroupe] = useState<Groupe | ''>('')
  const [erreur, setErreur] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => { if (open && classe) { setNom(classe.nom_classe); setProf(classe.teacher_id ?? ''); setGroupe(classe.groupe ?? ''); setErreur(null) } }, [open, classe])

  async function enregistrer() {
    if (!nom.trim()) return setErreur('Nom de classe requis.')
    setBusy(true); setErreur(null)
    try { await onSubmit(nom.trim(), prof || null, groupe || null); onOpenChange(false) } catch (e) { setErreur((e as Error).message) } finally { setBusy(false) }
  }

  return (
    <BottomSheet open={open} onOpenChange={onOpenChange} title="Modifier la classe (direction)" description={classe?.nom_classe}>
      <div className="space-y-3">
        <TextField label="Nom de la classe" value={nom} onChange={(e) => setNom(e.target.value)} maxLength={40} autoComplete="off" />
        <SelectField label="Professeur principal" value={prof} onChange={(e) => setProf(e.target.value)}>
          <option value="">— Aucun —</option>
          {teachers.map((p) => <option key={p.id} value={p.id}>{p.prenom} {p.nom}</option>)}
        </SelectField>
        <Segmented label="Groupe" value={groupe} onChange={setGroupe} className="w-full"
          options={[{ value: 'GRANDS', label: 'Grands' }, { value: 'PETITS', label: 'Petits' }, { value: '', label: 'Non précisé' }]} />
        <p className="text-xs text-muted">Grands le matin et petits l’après-midi le samedi et pendant les vacances ; l’inverse le mercredi.</p>
        {erreur && <p role="alert" className="text-sm text-danger">{erreur}</p>}
        <Button size="lg" block disabled={busy} onClick={() => void enregistrer()}>Enregistrer</Button>
      </div>
    </BottomSheet>
  )
}
