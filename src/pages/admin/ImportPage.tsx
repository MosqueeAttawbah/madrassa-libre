import { AlertTriangle, CheckCircle2, Download, FileSpreadsheet, Loader2, Upload, XCircle } from 'lucide-react'
import { useRef, useState } from 'react'
import { TopBar } from '../../components/shell/TopBar'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/PressableCard'
import { useToast } from '../../components/ui/Toast'
import { t } from '../../lib/i18n'
import { motDePasseProvisoire } from '../../lib/identifiant'
import { api } from '../../lib/api'
import { downloadCredentials, parseWorkbook, type Identifiant, type ParseResult } from '../../lib/import/excel'
import { haptic } from '../../lib/native/haptics'
import { useImport } from '../../lib/hooks/management'
import { useSession } from '../../lib/hooks/session'
import type { AccountInput, ImportResult } from '../../lib/types'

type Etape = 'idle' | 'running' | 'done'
type Statut = 'attente' | 'encours' | 'ok' | 'erreur'

function Step({ label, statut, detail }: { label: string; statut: Statut; detail?: string }) {
  const icon = statut === 'encours' ? <Loader2 aria-hidden size={18} className="animate-spin text-primary" />
    : statut === 'ok' ? <CheckCircle2 aria-hidden size={18} className="text-success" />
    : statut === 'erreur' ? <XCircle aria-hidden size={18} className="text-danger" />
    : <span className="h-[18px] w-[18px] rounded-full border-2 border-line" />
  return (
    <li className="flex items-start gap-3 py-2">
      <span className="mt-0.5">{icon}</span>
      <span><span className="font-medium">{label}</span>{detail && <span className="block text-sm text-muted">{detail}</span>}</span>
    </li>
  )
}

export function ImportPage() {
  const me = useSession()
  const toast = useToast()
  const imp = useImport()
  const fileRef = useRef<HTMLInputElement>(null)
  const [analyse, setAnalyse] = useState<ParseResult | null>(null)
  const [fichier, setFichier] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [etape, setEtape] = useState<Etape>('idle')
  const [statuts, setStatuts] = useState<Record<1 | 2 | 3, { s: Statut; d?: string }>>({ 1: { s: 'attente' }, 2: { s: 'attente' }, 3: { s: 'attente' } })
  const [resultat, setResultat] = useState<ImportResult | null>(null)
  const [identifiants, setIdentifiants] = useState<Identifiant[]>([])

  async function choisir(f: File | undefined) {
    if (!f) return
    setBusy(true); setFichier(f.name); setEtape('idle'); setResultat(null); setIdentifiants([])
    try { setAnalyse(await parseWorkbook(f)) }
    catch (e) { toast.show(`Lecture impossible : ${(e as Error).message}`, { tone: 'error' }); setAnalyse(null) }
    finally { setBusy(false) }
  }

  const erreurs = analyse?.issues.filter((i) => i.niveau === 'erreur') ?? []
  const avertissements = analyse?.issues.filter((i) => i.niveau === 'avertissement') ?? []
  const p = analyse?.payload
  const comptesFamille = p?.familles.filter((f) => f.creer_compte) ?? []
  const set = (n: 1 | 2 | 3, s: Statut, d?: string) => setStatuts((x) => ({ ...x, [n]: { s, d } }))

  async function lancer() {
    if (!p) return
    setEtape('running')
    const creds: Identifiant[] = []
    const resume = (r: { ok: boolean }[]) => t('admin.import.accountsResult', { ok: r.filter((x) => x.ok).length, ko: r.filter((x) => !x.ok).length })

    // 1. Comptes de l'équipe (nécessaires pour rattacher les professeurs aux classes)
    set(1, 'encours')
    const equipe: AccountInput[] = p.equipe.map((e) => ({ identifiant: e.email, password: motDePasseProvisoire(), role: e.role, nom: e.nom, prenom: e.prenom || null, telephone: e.telephone || null }))
    const r1 = equipe.length ? await imp.createAccounts(equipe) : []
    // Directeur désigné dans la feuille Équipe (rôle « Directeur »)
    for (const [i, r] of r1.entries()) {
      if (p.equipe[i]!.direction && r.ok && r.id) await api.setDirection(r.id, p.equipe[i]!.direction!).catch(() => undefined)
      const statut = p.equipe[i]!.statut
      if (statut && statut !== 'PROFESSEUR' && r.ok && r.id) await api.setStatutProf(r.id, statut).catch(() => undefined)
    }
    r1.forEach((r, i) => creds.push({ role: t(`roles.${equipe[i]!.role}`), nom: `${equipe[i]!.prenom ?? ''} ${equipe[i]!.nom}`.trim(), identifiant: r.identifiant,
      motDePasse: r.ok ? equipe[i]!.password : '', telephone: equipe[i]!.telephone ?? '', statut: r.ok ? 'Créé' : `Non créé : ${r.error}` }))
    set(1, r1.every((r) => r.ok || r.error?.includes('déjà')) ? 'ok' : 'erreur', equipe.length ? resume(r1) : 'Aucun')

    // 2. Familles, classes, élèves, inscriptions (une transaction côté base)
    set(2, 'encours')
    let res: ImportResult
    try {
      res = await imp.importData(p)
      setResultat(res)
      set(2, 'ok', t('admin.import.result', { familles: res.familles, eleves: res.eleves_crees, maj: res.eleves_mis_a_jour, inscriptions: res.inscriptions })
        + (res.paiements !== undefined ? ` · ${t('admin.import.paymentsResult', { n: res.paiements, deja: res.paiements_deja_presents ?? 0 })}` : ''))
    } catch (e) {
      set(2, 'erreur', (e as Error).message); set(3, 'erreur', 'Non lancé')
      setEtape('done'); setIdentifiants(creds); return
    }

    // 3. Comptes des familles (identifiant = e-mail, sinon code famille)
    set(3, 'encours')
    const fam: AccountInput[] = comptesFamille.map((f) => ({ identifiant: f.email || f.code, password: motDePasseProvisoire(), role: 'famille', nom: f.nom_famille,
      prenom: f.resp1_prenom || null, telephone: f.resp1_tel || null, family_id: res.codes[f.code] ?? null, code_famille: f.code }))
    const r3 = fam.length ? await imp.createAccounts(fam) : []
    r3.forEach((r, i) => creds.push({ role: t('roles.famille'), nom: `${fam[i]!.nom} (${fam[i]!.code_famille})`, identifiant: r.identifiant,
      motDePasse: r.ok ? fam[i]!.password : '', telephone: fam[i]!.telephone ?? '', statut: r.ok ? 'Créé' : `Non créé : ${r.error}` }))
    set(3, r3.every((r) => r.ok || r.error?.includes('déjà')) ? 'ok' : 'erreur', fam.length ? resume(r3) : 'Aucun')

    setIdentifiants(creds)
    setEtape('done')
    void imp.done()
    haptic.success()
  }

  return (
    <>
      <TopBar title={t('admin.import.title')} subtitle={t('admin.import.intro')} />
      <div className="mx-auto max-w-4xl space-y-4 px-4 lg:mx-0 lg:px-8">
        <Card className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <FileSpreadsheet aria-hidden size={36} className="shrink-0 text-success" />
          <div className="flex-1 text-sm">
            <div className="font-semibold">1. {t('admin.import.template')}</div>
            <div className="text-muted">Feuilles « Mode d'emploi », « Équipe », « Classes », « Familles », « Élèves » et « Paiements ».</div>
          </div>
          <a href="/modele_import_madrassa.xlsx" download className="pressable inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-surface px-4 text-sm font-semibold ring-1 ring-line hover:bg-surface-2">
            <Download aria-hidden size={16} />{t('admin.import.template')}
          </a>
        </Card>

        <Card className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <div className="flex-1 text-sm"><div className="font-semibold">2. {t('admin.import.pick')}</div>{fichier && <div className="text-muted">{fichier}</div>}</div>
            <input ref={fileRef} type="file" accept=".xlsx,.xls,.ods" className="hidden" onChange={(e) => { void choisir(e.target.files?.[0]); e.target.value = '' }} />
            <Button variant="secondary" disabled={busy || etape === 'running'} onClick={() => fileRef.current?.click()}><Upload aria-hidden size={16} />{t('admin.import.pick')}</Button>
          </div>
          {busy && <p className="flex items-center gap-2 text-sm text-muted"><Loader2 aria-hidden size={16} className="animate-spin" />{t('admin.import.analysing')}</p>}

          {analyse && p && (
            <div className="space-y-3">
              <p className="text-sm">{t('admin.import.summary', { equipe: p.equipe.length, classes: p.classes.length, familles: p.familles.length, eleves: p.eleves.length })}{p.paiements.length > 0 && ` · ${t('admin.import.payments', { n: p.paiements.length })}`}</p>
              <div className="flex flex-wrap gap-2">
                {erreurs.length ? <Badge tone="danger">{t('admin.import.errors', { n: erreurs.length })}</Badge> : <Badge tone="success">{t('admin.import.ready')}</Badge>}
                {avertissements.length > 0 && <Badge tone="warning">{t('admin.import.warnings', { n: avertissements.length })}</Badge>}
                {comptesFamille.length > 0 && <Badge tone="info">{t('admin.import.familyAccounts', { n: comptesFamille.length })}</Badge>}
              </div>
              {analyse.issues.length > 0 && (
                <div className="max-h-72 overflow-y-auto rounded-xl ring-1 ring-line">
                  <table className="w-full text-sm">
                    <thead className="sticky top-0 bg-surface-2 text-xs text-muted"><tr><th className="p-2 text-start">Feuille</th><th className="text-start">Ligne</th><th className="text-start">Problème</th></tr></thead>
                    <tbody>
                      {analyse.issues.map((i, k) => (
                        <tr key={k} className="border-t border-line">
                          <td className="p-2 whitespace-nowrap">{i.niveau === 'erreur' ? <XCircle aria-label="Erreur" size={14} className="me-1 inline text-danger" /> : <AlertTriangle aria-label="Avertissement" size={14} className="me-1 inline text-warning" />}{i.feuille}</td>
                          <td className="tabular-nums">{i.ligne || '—'}</td>
                          <td className="py-2 pe-2">{i.message}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </Card>

        {analyse && (
          <Card className="space-y-3">
            <div className="font-semibold">3. {t('admin.import.run')}</div>
            <ol>
              <Step label={t('admin.import.step1')} statut={statuts[1].s} detail={statuts[1].d} />
              <Step label={t('admin.import.step2')} statut={statuts[2].s} detail={statuts[2].d} />
              <Step label={t('admin.import.step3')} statut={statuts[3].s} detail={statuts[3].d} />
            </ol>
            {etape === 'idle' && (
              <Button size="lg" block disabled={erreurs.length > 0 || me.impersonating} onClick={() => void lancer()}>{t('admin.import.run')}</Button>
            )}
            {resultat && resultat.avertissements.length > 0 && (
              <ul className="space-y-1 rounded-xl bg-warning-soft p-3 text-sm">
                {resultat.avertissements.map((a, i) => <li key={i} className="flex gap-2"><AlertTriangle aria-hidden size={14} className="mt-0.5 shrink-0 text-warning" />{a}</li>)}
              </ul>
            )}
            {etape === 'done' && identifiants.length > 0 && (
              <div className="space-y-2 rounded-xl bg-primary-soft p-4">
                <div className="font-semibold">{t('admin.import.done')}</div>
                <Button onClick={() => void downloadCredentials(identifiants)}><Download aria-hidden size={16} />{t('admin.import.credentials')}</Button>
                <p className="text-xs text-muted">{t('admin.import.credentialsWarning')}</p>
              </div>
            )}
          </Card>
        )}
      </div>
    </>
  )
}
