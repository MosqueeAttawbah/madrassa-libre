import { ArrowRightLeft, Check, Search, UserPlus } from 'lucide-react'
import { useEffect, useState } from 'react'
import { genreClass } from '../../lib/genre'
import { t } from '../../lib/i18n'
import { normaliser } from '../../lib/search'
import type { EleveTrouve, InscriptionResultat, NouvelEleve } from '../../lib/types'
import { BottomSheet } from '../ui/BottomSheet'
import { Button } from '../ui/Button'
import { TextField, inputClass } from '../ui/Field'
import { Segmented } from '../ui/Segmented'

/**
 * Depuis l'appel : on cherche l'élève dans toute l'école. S'il est dans une autre classe, il est déplacé ici ;
 * s'il n'existe pas, il est créé (fiche famille à compléter). La direction et le secrétariat sont prévenus.
 */
export function AddStudentSheet({ open, onOpenChange, classe, annee, search, onEnroll }: {
  open: boolean
  onOpenChange: (o: boolean) => void
  classe: { id: string; nom_classe: string }
  annee: string
  search: (q: string, annee: string) => Promise<EleveTrouve[]>
  onEnroll: (studentId: string | null, eleve?: NouvelEleve) => Promise<InscriptionResultat>
}) {
  const [q, setQ] = useState('')
  const [resultats, setResultats] = useState<EleveTrouve[] | null>(null)
  const [creation, setCreation] = useState<NouvelEleve | null>(null)
  const [envoi, setEnvoi] = useState<string | null>(null)
  const [erreur, setErreur] = useState<string | null>(null)

  useEffect(() => { if (!open) { setQ(''); setResultats(null); setCreation(null); setErreur(null) } }, [open])
  useEffect(() => {
    if (normaliser(q).length < 2) { setResultats(null); return }
    let annule = false
    const h = setTimeout(() => { search(q, annee).then((r) => { if (!annule) setResultats(r) }).catch((e: Error) => setErreur(e.message)) }, 250)
    return () => { annule = true; clearTimeout(h) }
  }, [q, annee, search])

  async function inscrire(id: string | null, eleve?: NouvelEleve) {
    setErreur(null); setEnvoi(id ?? 'nouveau')
    try { await onEnroll(id, eleve); onOpenChange(false) } catch (e) { setErreur((e as Error).message) } finally { setEnvoi(null) }
  }

  function nouveau() {
    const mots = q.trim().split(/\s+/)
    setCreation({ prenom: mots.length > 1 ? mots.slice(0, -1).join(' ') : mots[0] ?? '', nom: mots.length > 1 ? mots.at(-1)! : '', date_naissance: null, genre: null })
  }

  const ici = (r: EleveTrouve) => !!r.classes?.split(', ').includes(classe.nom_classe)

  return (
    <BottomSheet open={open} onOpenChange={onOpenChange} title={t('enroll.title')} description={t('enroll.subtitle', { classe: classe.nom_classe })}>
      <div className="space-y-4">
        {!creation && (
          <>
            <div className="relative">
              <Search aria-hidden size={18} className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-muted" />
              <input type="search" autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('enroll.search')}
                aria-label={t('enroll.search')} className={`${inputClass} ps-10`} />
            </div>
            {resultats && resultats.length > 0 && (
              <ul className="divide-y divide-line overflow-hidden rounded-2xl ring-1 ring-line">
                {resultats.map((r) => (
                  <li key={r.id} className="flex items-center gap-3 px-3 py-2">
                    <div className="min-w-0 flex-1">
                      <div className={`font-semibold ${genreClass(r.genre)}`}>{r.prenom} {r.nom}</div>
                      <div className="text-sm text-muted">
                        {r.classes ? t('enroll.currently', { classes: r.classes }) : t('enroll.noClass')}
                        {r.date_naissance && ` · ${new Date(r.date_naissance).toLocaleDateString('fr-FR')}`}
                      </div>
                    </div>
                    {ici(r)
                      ? <span className="inline-flex items-center gap-1 text-sm text-success"><Check aria-hidden size={16} />{t('enroll.already')}</span>
                      : (
                        <Button size="sm" variant={r.classes ? 'secondary' : 'primary'} disabled={!!envoi} onClick={() => void inscrire(r.id)}>
                          {r.classes ? <><ArrowRightLeft aria-hidden size={16} />{t('enroll.move')}</> : <><UserPlus aria-hidden size={16} />{t('enroll.add')}</>}
                        </Button>
                      )}
                  </li>
                ))}
              </ul>
            )}
            {resultats && resultats.length === 0 && <p className="text-sm text-muted">{t('enroll.none')}</p>}
            {resultats && (
              <Button variant="secondary" block onClick={nouveau}><UserPlus aria-hidden size={18} />{t('enroll.create')}</Button>
            )}
            {!resultats && <p className="text-sm text-muted">{t('enroll.hint')}</p>}
          </>
        )}

        {creation && (
          <div className="space-y-3">
            <p className="text-sm text-muted">{t('enroll.createHint')}</p>
            <div className="grid grid-cols-2 gap-2">
              <TextField label={t('editFiche.firstName')} value={creation.prenom} autoComplete="off"
                onChange={(e) => setCreation({ ...creation, prenom: e.target.value })} />
              <TextField label={t('editFiche.lastName')} value={creation.nom} autoComplete="off"
                onChange={(e) => setCreation({ ...creation, nom: e.target.value })} />
            </div>
            <TextField label={t('editFiche.birthDate')} type="date" value={creation.date_naissance ?? ''}
              onChange={(e) => setCreation({ ...creation, date_naissance: e.target.value || null })} />
            <Segmented label={t('editFiche.gender')} value={creation.genre ?? ''} className="w-full"
              onChange={(g) => setCreation({ ...creation, genre: (g || null) as NouvelEleve['genre'] })}
              options={[{ value: 'F', label: t('editFiche.girl') }, { value: 'M', label: t('editFiche.boy') }, { value: '', label: '—' }]} />
            <div className="flex gap-2">
              <Button variant="secondary" onClick={() => setCreation(null)}>{t('common.cancel')}</Button>
              <Button className="flex-1" disabled={!!envoi || !creation.prenom.trim() || !creation.nom.trim()}
                onClick={() => void inscrire(null, { ...creation, prenom: creation.prenom.trim(), nom: creation.nom.trim().toUpperCase() })}>
                <UserPlus aria-hidden size={18} />{t('enroll.createSubmit', { classe: classe.nom_classe })}
              </Button>
            </div>
          </div>
        )}

        <p className="text-xs text-muted">{t('enroll.notice')}</p>
        {erreur && <p role="alert" className="text-sm text-danger">{erreur}</p>}
      </div>
    </BottomSheet>
  )
}
