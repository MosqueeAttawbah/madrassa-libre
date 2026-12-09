import { Bug, Lightbulb } from 'lucide-react'
import { useState } from 'react'
import { useParametres } from '../../lib/hooks/session'
import { supabase } from '../../lib/supabase'
import { Button } from '../ui/Button'
import { TextAreaField } from '../ui/Field'

/** Signaler un bug ou suggérer une amélioration : envoyé en notification au compte administrateur. */
export function SuggestionForm({ onEnvoye }: { onEnvoye: () => void }) {
  const partage = useParametres().data?.partager_suggestions !== false
  const [type, setType] = useState<'BUG' | 'AMELIORATION'>('BUG')
  const [texte, setTexte] = useState('')
  const [busy, setBusy] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)

  const envoyer = async () => {
    setBusy(true); setErreur(null)
    const { error } = await supabase.rpc('envoyer_suggestion', { p_type: type, p_texte: texte })
    setBusy(false)
    if (error) return setErreur(error.message)
    setTexte(''); onEnvoye()
  }

  const choix = (v: 'BUG' | 'AMELIORATION', label: string, Icon: typeof Bug) => (
    <button type="button" onClick={() => setType(v)} aria-pressed={type === v}
      className={`pressable flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl px-3 text-sm font-semibold ring-1 ${
        type === v ? 'bg-primary text-white ring-primary' : 'bg-surface text-ink ring-line'}`}>
      <Icon aria-hidden size={18} />{label}
    </button>
  )

  return (
    <div className="space-y-4">
      <div className="flex gap-2">{choix('BUG', 'Un bug', Bug)}{choix('AMELIORATION', 'Une amélioration', Lightbulb)}</div>
      <TextAreaField label={type === 'BUG' ? 'Que s’est-il passé ? (écran, ce que vous avez fait…)' : 'Quelle amélioration proposez-vous ?'}
        rows={5} value={texte} onChange={(e) => setTexte(e.target.value)} />
      {partage && (
        <p className="text-xs text-muted">Votre message est aussi transmis aux auteurs de l'application, <b>sans votre nom</b>, pour l'améliorer au profit de toutes les écoles qui l'utilisent.</p>
      )}
      {erreur && <p role="alert" className="text-sm text-danger">{erreur}</p>}
      <Button size="lg" block disabled={busy || texte.trim().length < 3} onClick={() => void envoyer()}>
        {busy ? 'Envoi…' : 'Envoyer à l’administrateur'}
      </Button>
    </div>
  )
}
