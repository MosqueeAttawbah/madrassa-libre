import { CalendarClock, ClipboardList, Lock, Plus, Repeat, UserPlus } from 'lucide-react'
import { useMemo, useState } from 'react'
import { TopBar } from '../components/shell/TopBar'
import { Badge, type Tone } from '../components/ui/Badge'
import { Button } from '../components/ui/Button'
import { SelectField, TextField } from '../components/ui/Field'
import { Card } from '../components/ui/PressableCard'
import { Segmented } from '../components/ui/Segmented'
import { EmptyState, ErrorState, ListSkeleton } from '../components/ui/States'
import { useToast } from '../components/ui/Toast'
import { formatCents, formatDate } from '../lib/format'
import { useCampagne, useFamillesPourInscription, useInscriptionActions, useInscriptions, useNotice } from '../lib/hooks/inscriptions'
import { NoticeRgpdValidation } from '../components/shared/NoticeRgpd'
import { useParametres, useSession } from '../lib/hooks/session'
import { useAllClasses } from '../lib/hooks/teacher'
import type { DemandeInscription, StatutInscription } from '../lib/types'

export const STATUT_INSCRIPTION: Record<StatutInscription, { label: string; tone: Tone }> = {
  EN_ATTENTE: { label: 'En attente de validation', tone: 'info' },
  LISTE_ATTENTE: { label: 'LISTE D\'ATTENTE', tone: 'warning' },
  VALIDEE: { label: 'Validée', tone: 'success' },
  REFUSEE: { label: 'Refusée', tone: 'danger' },
  NON_REINSCRIT: { label: 'Ne se réinscrit pas', tone: 'neutral' },
}

const euros = (m: number) => formatCents(Math.round(m * 100))

/**
 * Inscriptions de l'année suivante (migration 43) : secrétariat, administration, direction.
 * Les droits sont vérifiés par la base ; l'écran masque seulement les boutons inutiles.
 */
export default function InscriptionsPage() {
  const me = useSession()
  const toast = useToast()
  const estAdmin = me.role === 'admin'
  const estStaff = me.role === 'admin' || me.role === 'secretariat'
  const estDirection = me.role === 'professeur' && !!me.direction
  const { data: p } = useParametres()
  const { campagne, cible, error, isLoading, mutate } = useCampagne()
  const insc = useInscriptions(campagne ? campagne.annee_cible : null)
  const actions = useInscriptionActions()
  const [onglet, setOnglet] = useState<'demandes' | 'nouveaux' | 'passage'>('demandes')
  const [busy, setBusy] = useState(false)

  const faire = async (fn: () => Promise<unknown>, ok: string) => {
    setBusy(true)
    try { await fn(); toast.show(ok) } catch (e) { toast.show((e as Error).message, { tone: 'error' }) } finally { setBusy(false) }
  }

  const liste = insc.data ?? []
  const nouveaux = liste.filter((d) => d.type === 'NOUVELLE')
  const reinscrits = liste.filter((d) => d.type === 'REINSCRIPTION' && d.statut === 'VALIDEE')

  return (
    <>
      <TopBar title="Inscriptions" subtitle={cible ? `Année ${cible}` : undefined} />
      <div className="mx-auto max-w-3xl space-y-4 px-4 pb-24 pt-2 lg:mx-0 lg:px-8">
        {error ? <ErrorState error={error} onRetry={() => void mutate()} /> : isLoading || !p ? <ListSkeleton rows={2} /> : (
          <Campagne annee={cible!} campagne={campagne} estAdmin={estAdmin} peutDater={estStaff || estDirection} busy={busy}
            nbSansClasse={liste.filter((d) => d.statut === 'VALIDEE' && !d.class_id).length}
            onOuvrir={(date, ouverte) => void faire(() => actions.ouvrir(cible, date, ouverte), ouverte ? 'Inscriptions ouvertes.' : 'Inscriptions fermées.')}
            onDate={(date) => campagne && void faire(() => actions.dateLimite(campagne.annee_cible, date), 'Date limite enregistrée.')}
            onBasculer={() => campagne && void faire(async () => {
              const r = await actions.basculer(campagne.annee_cible)
              toast.show(`${r.classes} classes reconduites, ${r.eleves} élèves affectés, ${r.archives} élèves archivés.`)
            }, `Année ${campagne.annee_cible} en cours.`)} />
        )}

        {campagne && (
          <>
            <Segmented label="Rubrique" value={onglet} onChange={setOnglet} options={[
              { value: 'demandes', label: 'Demandes', count: liste.length },
              { value: 'nouveaux', label: 'Nouvel élève', count: nouveaux.filter((d) => !d.class_id && d.statut !== 'REFUSEE').length },
              { value: 'passage', label: 'Passage de classe', count: reinscrits.filter((d) => !d.class_id).length },
            ]} />
            {insc.error ? <ErrorState error={insc.error} onRetry={() => void insc.mutate()} />
              : !insc.data ? <ListSkeleton rows={4} />
              : onglet === 'demandes' ? (
                <Demandes liste={liste} annee={campagne.annee_cible} estStaff={estStaff} busy={busy}
                  onDecider={(d, v) => void faire(() => actions.decider(d.id, v), v ? 'Inscription validée.' : 'Inscription refusée.')}
                  onDemander={(fam, st, re, enfant) => faire(() => actions.demander(campagne.annee_cible, fam, st, re, enfant), 'Demande enregistrée.')} />
              ) : (
                <Affectations liste={onglet === 'nouveaux' ? nouveaux : reinscrits} type={onglet}
                  peutAffecter={estAdmin || estDirection || (onglet === 'nouveaux' && estStaff)} estStaff={estStaff} busy={busy}
                  onValider={(d) => void faire(() => actions.decider(d.id, true), 'Inscription validée.')}
                  onAffecter={(d, c) => void faire(() => actions.affecter(d.id, c), c ? 'Élève affecté.' : 'Affectation retirée.')} />
              )}
          </>
        )}
      </div>
    </>
  )
}

function Campagne({ annee, campagne, estAdmin, peutDater, busy, nbSansClasse, onOuvrir, onDate, onBasculer }: {
  annee: string; campagne: ReturnType<typeof useCampagne>['campagne']; estAdmin: boolean; peutDater: boolean; busy: boolean; nbSansClasse: number
  onOuvrir: (date: string | null, ouverte: boolean) => void; onDate: (date: string | null) => void; onBasculer: () => void
}) {
  const [date, setDate] = useState(campagne?.date_limite ?? '')
  const [confirmer, setConfirmer] = useState(false)
  if (!campagne) {
    return (
      <Card>
        <h2 className="mb-1 flex items-center gap-2 font-semibold"><ClipboardList aria-hidden size={18} className="text-primary" />Inscriptions {annee}</h2>
        {estAdmin ? (
          <div className="space-y-3">
            <p className="text-sm text-muted">Ouvrez les réinscriptions et les nouvelles inscriptions. Les familles pourront répondre depuis l'application jusqu'à la date limite.</p>
            <TextField label="Date limite (facultatif)" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            <Button disabled={busy} onClick={() => onOuvrir(date || null, true)}>Mettre en ligne les inscriptions {annee}</Button>
          </div>
        ) : <p className="text-sm text-muted">Les inscriptions {annee} ne sont pas encore ouvertes : l'administrateur les met en ligne.</p>}
      </Card>
    )
  }
  return (
    <Card>
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <h2 className="flex items-center gap-2 font-semibold"><ClipboardList aria-hidden size={18} className="text-primary" />Inscriptions {campagne.annee_cible}</h2>
        <Badge tone={campagne.ouverte ? 'success' : 'neutral'}>{campagne.ouverte ? 'En ligne' : 'Fermées'}</Badge>
        {campagne.date_limite && <Badge tone="info"><CalendarClock aria-hidden size={12} />avant le {formatDate(campagne.date_limite)}</Badge>}
      </div>
      {peutDater && (
        <div className="flex flex-wrap items-end gap-2">
          <div className="min-w-48 flex-1"><TextField label="Date limite pour les familles" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></div>
          <Button variant="secondary" disabled={busy || date === (campagne.date_limite ?? '')} onClick={() => onDate(date || null)}>Enregistrer</Button>
        </div>
      )}
      {estAdmin && (
        <div className="mt-3 flex flex-wrap gap-2 border-t border-line pt-3">
          <Button variant="secondary" disabled={busy} onClick={() => onOuvrir(null, !campagne.ouverte)}>
            {campagne.ouverte ? <><Lock aria-hidden size={16} />Fermer les inscriptions</> : 'Remettre en ligne'}
          </Button>
          {!confirmer ? (
            <Button variant="ghost" disabled={busy} onClick={() => setConfirmer(true)}><Repeat aria-hidden size={16} />Passer à l'année {campagne.annee_cible}</Button>
          ) : (
            <div className="w-full space-y-2 rounded-xl bg-warning-soft p-3 text-sm text-warning">
              <p>Classes reconduites à l'identique, élèves affectés inscrits dans leur nouvelle classe, non-réinscrits et refusés archivés, cotisations recalculées. {campagne.annee_cible} devient l'année en cours.</p>
              {nbSansClasse > 0 && <p className="font-semibold">{nbSansClasse} élève(s) validé(s) sans classe : affectez-les d'abord.</p>}
              <div className="flex gap-2">
                <Button variant="danger" disabled={busy || nbSansClasse > 0} onClick={() => { setConfirmer(false); onBasculer() }}>Confirmer le passage</Button>
                <Button variant="ghost" onClick={() => setConfirmer(false)}>Annuler</Button>
              </div>
            </div>
          )}
        </div>
      )}
    </Card>
  )
}

function LigneDemande({ d, children, grise = false }: { d: DemandeInscription; children?: React.ReactNode; grise?: boolean }) {
  const s = STATUT_INSCRIPTION[d.statut]
  return (
    <li className={`space-y-1 rounded-xl p-3 ${grise ? 'bg-surface-2 opacity-70' : d.statut === 'VALIDEE' && !d.class_id ? 'bg-danger-soft/60' : 'bg-surface'} ring-1 ring-line`}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-semibold">{d.eleve}</span>
        <span className="text-sm text-muted">{d.famille ?? '?'}{d.code_famille ? ` (${d.code_famille})` : ''}</span>
        <Badge tone={d.type === 'NOUVELLE' ? 'accent' : 'primary'}>{d.type === 'NOUVELLE' ? (d.source === 'HELLOASSO' ? 'Nouvelle · HelloAsso' : 'Nouvelle') : 'Réinscription'}</Badge>
        <Badge tone={s.tone}>{s.label}</Badge>
        {d.class_id && <Badge tone="success">V (validé) affecté à {d.classe_affectee}</Badge>}
      </div>
      {d.classe_actuelle && <p className="text-xs text-muted">Classe actuelle : {d.classe_actuelle}</p>}
      {d.motif_attente && (
        <p className="text-sm text-warning">Motif : {d.motif_attente}{d.montant_impaye != null ? ` — ${euros(d.montant_impaye)}` : ''}</p>
      )}
      {d.commentaire && <p className="text-sm">« {d.commentaire} »</p>}
      {d.famille_proposee && !d.family_id && (
        <p className="text-xs text-muted">Nouvelle famille : {[d.famille_proposee.resp1_prenom, d.famille_proposee.resp1_nom, d.famille_proposee.resp1_tel, d.famille_proposee.email].filter(Boolean).join(' · ')}</p>
      )}
      <p className="text-xs text-muted">Saisie par {d.demande_par ?? 'HelloAsso'} le {formatDate(d.maj_le)}</p>
      {children}
    </li>
  )
}

function Demandes({ liste, annee, estStaff, busy, onDecider, onDemander }: {
  liste: DemandeInscription[]; annee: string; estStaff: boolean; busy: boolean
  onDecider: (d: DemandeInscription, valider: boolean) => void
  onDemander: (familyId: string, studentId: string | null, reinscrire: boolean, enfant?: { nom: string; prenom: string; date_naissance: string | null; genre: 'F' | 'M' | null }) => Promise<void>
}) {
  const [filtre, setFiltre] = useState<'tous' | StatutInscription>('tous')
  const [saisie, setSaisie] = useState(false)
  const vus = filtre === 'tous' ? liste : liste.filter((d) => d.statut === filtre)
  const nb = (s: StatutInscription) => liste.filter((d) => d.statut === s).length
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Segmented label="Filtrer" value={filtre} onChange={setFiltre} options={[
          { value: 'tous', label: 'Toutes', count: liste.length },
          { value: 'LISTE_ATTENTE', label: 'Liste d\'attente', count: nb('LISTE_ATTENTE') },
          { value: 'EN_ATTENTE', label: 'À valider', count: nb('EN_ATTENTE') },
          { value: 'NON_REINSCRIT', label: 'Non réinscrits', count: nb('NON_REINSCRIT') },
        ]} />
        <Button variant="secondary" size="sm" onClick={() => setSaisie((v) => !v)}><Plus aria-hidden size={16} />Saisir pour une famille</Button>
      </div>
      {saisie && <SaisieFamille annee={annee} busy={busy} onDemander={onDemander} />}
      {vus.length === 0 ? <EmptyState title="Aucune demande" /> : (
        <ul className="space-y-2">
          {vus.map((d) => (
            <LigneDemande key={d.id} d={d}>
              {estStaff && ['EN_ATTENTE', 'LISTE_ATTENTE', 'REFUSEE'].includes(d.statut) && (
                <div className="flex flex-wrap gap-2 pt-1">
                  <Button size="sm" disabled={busy} onClick={() => onDecider(d, true)}>
                    {d.statut === 'LISTE_ATTENTE' ? 'Valider (lever la liste d\'attente)' : 'Valider'}
                  </Button>
                  {d.statut !== 'REFUSEE' && <Button size="sm" variant="ghost" disabled={busy} onClick={() => onDecider(d, false)}>Refuser</Button>}
                </div>
              )}
            </LigneDemande>
          ))}
        </ul>
      )}
    </div>
  )
}

/** Saisie par le secrétariat, l'administration ou la direction pour une famille. */
function SaisieFamille({ annee, busy, onDemander }: {
  annee: string; busy: boolean
  onDemander: (familyId: string, studentId: string | null, reinscrire: boolean, enfant?: { nom: string; prenom: string; date_naissance: string | null; genre: 'F' | 'M' | null }) => Promise<void>
}) {
  const { data: familles } = useFamillesPourInscription(true)
  const [familyId, setFamilyId] = useState('')
  const [nouveau, setNouveau] = useState({ prenom: '', nom: '', date_naissance: '', genre: '' })
  const f = familles?.find((x) => x.id === familyId)
  const { data: notice } = useNotice(familyId || null)
  const signee = !!notice?.a_jour
  return (
    <Card className="space-y-3">
      <SelectField label={`Famille (inscriptions ${annee})`} value={familyId} onChange={(e) => setFamilyId(e.target.value)}>
        <option value="">Choisir…</option>
        {(familles ?? []).map((x) => <option key={x.id} value={x.id}>{x.nom_famille}{x.code_famille ? ` (${x.code_famille})` : ''}</option>)}
      </SelectField>
      {f && (
        <>
          <NoticeRgpdValidation familyId={f.id} papier />
          <ul className="space-y-2">
            {f.enfants.map((e) => (
              <li key={e.id} className="flex flex-wrap items-center gap-2 text-sm">
                <span className="flex-1 font-medium">{e.prenom} {e.nom}</span>
                <Button size="sm" disabled={busy || !signee} onClick={() => void onDemander(f.id, e.id, true)}>Réinscrire</Button>
                <Button size="sm" variant="ghost" disabled={busy} onClick={() => void onDemander(f.id, e.id, false)}>Ne se réinscrit pas</Button>
              </li>
            ))}
          </ul>
          <div className="grid gap-2 border-t border-line pt-3 sm:grid-cols-2">
            <TextField label="Prénom du nouvel enfant" value={nouveau.prenom} onChange={(e) => setNouveau({ ...nouveau, prenom: e.target.value })} />
            <TextField label="Nom" value={nouveau.nom || f.nom_famille} onChange={(e) => setNouveau({ ...nouveau, nom: e.target.value })} />
            <TextField label="Date de naissance" type="date" value={nouveau.date_naissance} onChange={(e) => setNouveau({ ...nouveau, date_naissance: e.target.value })} />
            <SelectField label="Genre" value={nouveau.genre} onChange={(e) => setNouveau({ ...nouveau, genre: e.target.value })}>
              <option value="">—</option><option value="F">Fille</option><option value="M">Garçon</option>
            </SelectField>
          </div>
          <Button variant="secondary" disabled={busy || !signee || !nouveau.prenom.trim()} onClick={() => void onDemander(f.id, null, true, {
            prenom: nouveau.prenom, nom: nouveau.nom || f.nom_famille, date_naissance: nouveau.date_naissance || null, genre: (nouveau.genre || null) as 'F' | 'M' | null,
          }).then(() => setNouveau({ prenom: '', nom: '', date_naissance: '', genre: '' }))}><UserPlus aria-hidden size={16} />Inscrire ce nouvel enfant</Button>
        </>
      )}
    </Card>
  )
}

/**
 * « Nouvel élève » et « Passage de classe » : élève sans classe en rouge pâle ;
 * une fois affecté, il reste dans la liste, grisé, avec la pastille « V (validé) affecté à … ».
 */
function Affectations({ liste, type, peutAffecter, estStaff, busy, onValider, onAffecter }: {
  liste: DemandeInscription[]; type: 'nouveaux' | 'passage'; peutAffecter: boolean; estStaff: boolean; busy: boolean
  onValider: (d: DemandeInscription) => void; onAffecter: (d: DemandeInscription, classId: string | null) => void
}) {
  const { data: classes } = useAllClasses()
  const tries = useMemo(() => [...liste].filter((d) => d.statut !== 'REFUSEE')
    .sort((a, b) => Number(!!a.class_id) - Number(!!b.class_id) || (a.classe_actuelle ?? '').localeCompare(b.classe_actuelle ?? '') || a.eleve.localeCompare(b.eleve)), [liste])
  if (tries.length === 0) {
    return <EmptyState title={type === 'nouveaux' ? 'Aucun nouvel élève' : 'Aucun élève réinscrit pour l\'instant'} />
  }
  return (
    <div className="space-y-2">
      <p className="text-sm text-muted">
        {type === 'nouveaux' ? 'Nouveaux élèves : validez l\'inscription puis choisissez la classe.' : 'Réinscrits : la direction choisit la classe de l\'an prochain selon le niveau.'}
        {' '}En rouge pâle : pas encore de classe. Les classes de cette année sont reconduites à l'identique au changement d'année.
      </p>
      <ul className="space-y-2">
        {tries.map((d) => (
          <LigneDemande key={d.id} d={d} grise={!!d.class_id}>
            {d.statut === 'VALIDEE' && peutAffecter && (
              <div className="max-w-xs pt-1">
                <SelectField label="Classe l'an prochain" value={d.class_id ?? ''} disabled={busy} onChange={(e) => onAffecter(d, e.target.value || null)}>
                  <option value="">— Aucune —</option>
                  {(classes ?? []).map((c) => <option key={c.id} value={c.id}>{c.nom_classe}</option>)}
                </SelectField>
              </div>
            )}
            {d.statut !== 'VALIDEE' && estStaff && (
              <div className="pt-1"><Button size="sm" disabled={busy} onClick={() => onValider(d)}>Valider l'inscription</Button></div>
            )}
          </LigneDemande>
        ))}
      </ul>
    </div>
  )
}
