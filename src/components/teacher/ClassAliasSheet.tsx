import { useEffect, useState } from 'react'
import { useSWRConfig } from 'swr'
import { api } from '../../lib/api'
import type { ChangeRequestInput, Classe } from '../../lib/types'
import { BottomSheet } from '../ui/BottomSheet'
import { Button } from '../ui/Button'
import { TextField } from '../ui/Field'
import { useToast } from '../ui/Toast'
import { ClassNameForm } from './ClassNameForm'

/**
 * « Nom de la classe » : chaque professeur donne à la classe le nom qu'il veut (lui seul le voit).
 * Si le nom officiel est faux, il peut aussi proposer une correction (validée par la direction).
 */
export function ClassAliasSheet({ classe, alias, classes, open, onOpenChange, onRequest }: {
  classe: Classe | undefined
  alias: string
  classes: Classe[]
  open: boolean
  onOpenChange: (o: boolean) => void
  onRequest: (input: ChangeRequestInput) => Promise<void>
}) {
  const toast = useToast()
  const { mutate } = useSWRConfig()
  const [nom, setNom] = useState('')
  const [officiel, setOfficiel] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)
  useEffect(() => { if (open) { setNom(alias); setOfficiel(false); setErreur(null) } }, [open, alias])

  async function enregistrer(valeur: string | null) {
    if (!classe) return
    try {
      await api.setClassAlias(classe.id, valeur && valeur.trim() !== classe.nom_classe ? valeur : null)
      await mutate((k) => Array.isArray(k) && k[0] === 'aliases')
      toast.show(valeur ? 'Nom de la classe personnalisé (visible de vous seul).' : 'Nom officiel rétabli.')
      onOpenChange(false)
    } catch (e) { setErreur((e as Error).message) }
  }

  return (
    <BottomSheet open={open} onOpenChange={onOpenChange} title="Nom de la classe" description={classe ? `Nom officiel : ${classe.nom_classe}` : undefined}>
      {classe && !officiel && (
        <div className="space-y-3">
          <p className="text-sm text-muted">Donnez à cette classe le nom qui vous parle : vous seul le voyez, les autres gardent le nom officiel.</p>
          <TextField label="Mon nom pour cette classe" value={nom} maxLength={40} onChange={(e) => setNom(e.target.value)} placeholder={classe.nom_classe} />
          {erreur && <p role="alert" className="text-sm text-danger">{erreur}</p>}
          <Button size="lg" block disabled={!nom.trim()} onClick={() => void enregistrer(nom.trim())}>Enregistrer</Button>
          {alias !== classe.nom_classe && <Button variant="secondary" block onClick={() => void enregistrer(null)}>Revenir au nom officiel</Button>}
          <Button variant="ghost" block onClick={() => setOfficiel(true)}>Le nom officiel est faux ? Proposer une correction</Button>
        </div>
      )}
      {classe && officiel && (
        <ClassNameForm classe={classe} classes={classes} onSubmit={async (input) => { await onRequest(input); onOpenChange(false) }} />
      )}
    </BottomSheet>
  )
}
