import { Check, ExternalLink, Mail, MessageCircle, MessageSquare, Send, XCircle } from 'lucide-react'
import { useMemo, useState } from 'react'
import { formatCents, fromNow } from '../../lib/format'
import { t } from '../../lib/i18n'
import { channelHref, messageRelance, resumeRelance, type Channel } from '../../lib/messages'
import { haptic } from '../../lib/native/haptics'
import { RELANCES_GROUPEES } from '../../lib/env'
import { segmentsSms, versGsm7 } from '../../lib/sms'
import { useReminderHistory, useSendReminders } from '../../lib/hooks/reminders'
import { useParametres, useSession } from '../../lib/hooks/session'
import type { CanalRelance, FamilyBalance, Parametres, ReminderResult } from '../../lib/types'
import { Badge } from '../ui/Badge'
import { Button } from '../ui/Button'
import { inputClass } from '../ui/Field'
import { Segmented } from '../ui/Segmented'
import { useToast } from '../ui/Toast'

/** Modèle par défaut : les {variables} sont remplacées PAR LE SERVEUR avec les montants réels de la base. */
// Conçu pour tenir en 1 SMS (≤ 160 caractères avec des valeurs courantes)
const MODELE_DEFAUT = 'Assalamou alaykoum {prenom}. Reste à régler : {solde} (cotisation {annee}). Règlement au secrétariat ou dans l\'appli. {etablissement}'
const VARIABLES = ['prenom', 'famille', 'solde', 'du', 'regle', 'annee', 'etablissement']

const emailReel = (e: string | null | undefined) => !!e && !e.endsWith('.invalid')
/** Les deux e-mails de la famille (relance envoyée aux deux). */
const emailsRelance = (f: FamilyBalance) => [f.email_principal, f.email_secondaire].filter(emailReel).join(',') || null
const texteRelance = (f: FamilyBalance, p: Parametres | undefined) => messageRelance({ prenomResp: f.resp1_prenom, nomResp: f.resp1_nom || f.nom_famille, nbEnfants: f.nb_eleves,
  soldeCents: f.solde_cents, totalDuCents: f.total_du_cents, totalRegleCents: f.total_regle_cents, annee: f.annee_scolaire,
  lienPaiement: p?.lien_paiement, iban: p?.iban, etablissement: p?.nom_etablissement })
const remplir = (m: string, f: FamilyBalance, etab: string) => m.replace(/\{(\w+)\}/g, (x, k: string) => ({
  prenom: f.resp1_prenom, famille: f.nom_famille, solde: formatCents(f.solde_cents), du: formatCents(f.total_du_cents),
  regle: formatCents(f.total_regle_cents), annee: f.annee_scolaire, etablissement: etab,
} as Record<string, string>)[k] ?? x)

export function ReminderComposer({ families, etablissement }: { families: FamilyBalance[]; etablissement: string }) {
  const me = useSession()
  const { data: parametres } = useParametres()
  const toast = useToast()
  const history = useReminderHistory()
  const send = useSendReminders()
  const enRetard = useMemo(() => families.filter((f) => f.solde_cents > 0).sort((a, b) => b.solde_cents - a.solde_cents), [families])
  const [mode, setMode] = useState<'groupe' | 'unitaire'>(RELANCES_GROUPEES ? 'groupe' : 'unitaire')
  const [selection, setSelection] = useState<Set<string>>(() => new Set(enRetard.map((f) => f.family_id)))
  const [canaux, setCanaux] = useState<Set<CanalRelance>>(new Set(['SMS']))
  const [modele, setModele] = useState(MODELE_DEFAUT)
  const [sujet, setSujet] = useState(`${etablissement} — rappel de cotisation`)
  const [apercu, setApercu] = useState<string | null>(enRetard[0]?.family_id ?? null)
  const [envoi, setEnvoi] = useState(false)
  const [resultats, setResultats] = useState<ReminderResult[] | null>(null)
  // Mode unitaire (WhatsApp / SMS / e-mail depuis l'appareil)
  const [channel, setChannel] = useState<Channel>('whatsapp')
  const [ouverts, setOuverts] = useState<Set<string>>(new Set())

  const derniere = useMemo(() => {
    const m = new Map<string, string>()
    for (const h of history.data ?? []) if (h.statut === 'ENVOYE' && !m.has(h.family_id)) m.set(h.family_id, h.envoye_le)
    return m
  }, [history.data])

  const choisies = enRetard.filter((f) => selection.has(f.family_id))
  const nbSms = canaux.has('SMS') ? choisies.filter((f) => (f.resp1_tel ?? f.resp2_tel ?? '').replace(/\D/g, '').length >= 9).length : 0
  const nbMail = canaux.has('EMAIL') ? choisies.filter((f) => emailReel(f.email_principal)).length : 0
  const sansMail = canaux.has('EMAIL') ? choisies.length - nbMail : 0
  const famApercu = enRetard.find((f) => f.family_id === apercu)
  // Espaces insécables (formatage des montants) → espaces simples : sinon le SMS passe en Unicode (2× plus cher)
  const texteApercu = famApercu ? remplir(modele, famApercu, etablissement).replace(/[\u202f\u00a0]/g, ' ') : ''
  const seg = segmentsSms(texteApercu)

  // Envoi un par un : lien de la famille selon le canal ; « Relance suivante » enchaîne les familles non encore ouvertes
  const hrefDe = (f: FamilyBalance) => channelHref(channel, { tel: f.resp1_tel ?? f.resp2_tel ?? '', email: emailsRelance(f) },
    `${etablissement} — cotisation`, texteRelance(f, parametres))
  const avecContact = choisies.filter((f) => hrefDe(f))
  const suivante = avecContact.find((f) => !ouverts.has(f.family_id))

  const toggle = (id: string) => setSelection((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n })
  const toggleCanal = (c: CanalRelance) => setCanaux((s) => { const n = new Set(s); if (n.has(c)) n.delete(c); else n.add(c); return n })

  async function envoyer() {
    const resume = [nbSms && `${nbSms} SMS (≈ ${nbSms * seg.segments} crédit(s))`, nbMail && `${nbMail} e-mail(s)`].filter(Boolean).join(' et ')
    if (!window.confirm(t('reminders.confirm', { resume }))) return
    setEnvoi(true); setResultats(null)
    try {
      const r = await send({ family_ids: choisies.map((f) => f.family_id), canaux: [...canaux], modele, sujet })
      setResultats(r)
      const ok = r.filter((x) => x.ok).length
      haptic.success()
      toast.show(t('reminders.sent', { ok, ko: r.length - ok }), { tone: r.length - ok ? 'info' : 'success' })
    } catch (e) {
      haptic.error(); toast.show((e as Error).message, { tone: 'error' })
    } finally { setEnvoi(false) }
  }

  if (!enRetard.length) return <p className="rounded-2xl bg-success-soft p-6 text-center text-success">{t('reminders.none')}</p>

  const liste = (
    <section className="overflow-hidden rounded-2xl bg-surface ring-1 ring-line">
      <div className="flex items-center justify-between gap-2 border-b border-line p-3">
        <label className="flex min-h-11 items-center gap-2 text-sm font-medium">
          <input type="checkbox" className="h-5 w-5 accent-[var(--c-primary)]" checked={selection.size === enRetard.length}
            onChange={(e) => setSelection(e.target.checked ? new Set(enRetard.map((f) => f.family_id)) : new Set())} />
          {t('reminders.selected', { n: selection.size })}
        </label>
      </div>
      <ul className="max-h-[60dvh] divide-y divide-line overflow-y-auto">
        {enRetard.map((f) => {
          const r = resultats?.filter((x) => x.family_id === f.family_id) ?? []
          return (
            <li key={f.family_id} className={`flex items-center gap-3 px-3 ${apercu === f.family_id ? 'bg-primary-soft/60' : ''}`}>
              <input type="checkbox" aria-label={f.nom_famille} className="h-5 w-5 shrink-0 accent-[var(--c-primary)]"
                checked={selection.has(f.family_id)} onChange={() => toggle(f.family_id)} />
              <button onClick={() => setApercu(f.family_id)} className="flex min-h-14 min-w-0 flex-1 items-center justify-between gap-2 text-start">
                <span className="min-w-0">
                  <span className="block break-words font-medium">{f.nom_famille}{f.code_famille && <span className="ms-1.5 font-mono text-xs text-muted">{f.code_famille}</span>}</span>
                  <span className="block break-words text-xs text-muted">
                    {f.resp1_prenom} · {f.resp1_tel}{!emailReel(f.email_principal) && ` · ${t('reminders.noEmail')}`}
                    {derniere.get(f.family_id) && ` · ${t('reminders.last')} ${fromNow(derniere.get(f.family_id)!)}`}
                  </span>
                </span>
                <span className="flex shrink-0 items-center gap-1.5">
                  {r.map((x) => (
                    <Badge key={x.canal} tone={x.ok ? 'success' : 'danger'}>
                      {x.ok ? <Check aria-hidden size={12} /> : <XCircle aria-hidden size={12} />}{x.canal === 'SMS' ? 'SMS' : '@'}
                    </Badge>
                  ))}
                  {mode === 'unitaire' && ouverts.has(f.family_id) && <Badge tone="success"><Check aria-hidden size={12} />{t('reminders.sentMark')}</Badge>}
                  <span className="font-semibold text-danger tabular-nums">{formatCents(f.solde_cents)}</span>
                </span>
              </button>
            </li>
          )
        })}
      </ul>
    </section>
  )

  return (
    <div className="space-y-4">
      {RELANCES_GROUPEES && (
        <Segmented label="Mode d'envoi" value={mode} onChange={setMode} options={[
          { value: 'groupe', label: t('reminders.modeBulk') }, { value: 'unitaire', label: t('reminders.modeOne') },
        ]} />
      )}

      <div className="grid gap-4 lg:grid-cols-[1fr_1.1fr]">
        {liste}

        {mode === 'groupe' ? (
          <section className="space-y-4 rounded-2xl bg-surface p-4 ring-1 ring-line">
            <fieldset>
              <legend className="mb-2 text-sm font-semibold">{t('reminders.channel')}</legend>
              <div className="grid grid-cols-2 gap-2">
                {(['SMS', 'EMAIL'] as const).map((c) => (
                  <label key={c} className={`pressable flex min-h-12 cursor-pointer items-center gap-2 rounded-xl px-3 ring-1 ${canaux.has(c) ? 'bg-primary-soft text-primary ring-primary/40' : 'ring-line'}`}>
                    <input type="checkbox" className="h-5 w-5 accent-[var(--c-primary)]" checked={canaux.has(c)} onChange={() => toggleCanal(c)} />
                    {c === 'SMS' ? <MessageSquare aria-hidden size={18} /> : <Mail aria-hidden size={18} />}
                    <span className="font-medium">{c === 'SMS' ? 'SMS' : t('reminders.channels.email')}</span>
                    <span className="ms-auto text-xs tabular-nums">{c === 'SMS' ? nbSms : nbMail}</span>
                  </label>
                ))}
              </div>
              {sansMail > 0 && <p className="mt-1 text-xs text-muted">{t('reminders.noEmailCount', { n: sansMail })}</p>}
            </fieldset>

            {canaux.has('EMAIL') && (
              <label className="block text-sm font-medium">{t('reminders.subject')}
                <input value={sujet} onChange={(e) => setSujet(e.target.value)} className={`${inputClass} mt-1`} />
              </label>
            )}
            <label className="block text-sm font-medium">{t('reminders.template')}
              <textarea value={modele} onChange={(e) => setModele(e.target.value)} rows={6} className={`${inputClass} mt-1 py-2 font-mono text-sm`} />
            </label>
            <div className="flex flex-wrap gap-1">
              {VARIABLES.map((v) => (
                <button key={v} type="button" onClick={() => setModele((m) => `${m}{${v}}`)} className="min-h-8 rounded-full bg-surface-2 px-2.5 font-mono text-xs hover:bg-primary-soft">{`{${v}}`}</button>
              ))}
            </div>

            {famApercu && (
              <div className="rounded-xl bg-surface-2 p-3">
                <div className="mb-1 flex items-center justify-between gap-2 text-xs text-muted">
                  <span>{t('reminders.preview')} — {famApercu.nom_famille}</span>
                  {canaux.has('SMS') && (
                    <span className={seg.unicode ? 'text-warning' : ''}>
                      {seg.caracteres} car. · {seg.segments} SMS{seg.unicode && ` (${t('reminders.unicode')})`}
                    </span>
                  )}
                </div>
                <p className="text-sm whitespace-pre-wrap">{texteApercu}</p>
                {canaux.has('SMS') && seg.unicode && (
                  <Button variant="ghost" size="sm" className="mt-1" onClick={() => setModele(versGsm7(modele))}>{t('reminders.toGsm')}</Button>
                )}
              </div>
            )}
            <p className="text-xs text-muted">{t('reminders.serverAmounts')}</p>
            <Button size="lg" block disabled={envoi || me.impersonating || !choisies.length || !canaux.size || (!nbSms && !nbMail)} onClick={() => void envoyer()}>
              <Send aria-hidden size={18} />
              {envoi ? t('reminders.sending') : t('reminders.sendBulk', { n: nbSms + nbMail })}
            </Button>
          </section>
        ) : (
          <section className="space-y-3 rounded-2xl bg-surface p-4 ring-1 ring-line">
            <Segmented label={t('reminders.channel')} value={channel} onChange={setChannel} options={[
              { value: 'whatsapp', label: t('reminders.channels.whatsapp') }, { value: 'sms', label: t('reminders.channels.sms') },
              { value: 'email', label: t('reminders.channels.email') },
            ]} />
            <p className="text-xs text-muted">{t('reminders.oneByOneHint')}</p>
            {suivante && hrefDe(suivante) ? (
              <a href={hrefDe(suivante)!} target="_blank" rel="noreferrer"
                onClick={() => { setOuverts((s) => new Set(s).add(suivante.family_id)); setApercu(suivante.family_id) }}
                className="pressable flex min-h-14 items-center justify-center gap-2 rounded-2xl bg-primary px-4 text-base font-semibold text-primary-ink">
                <Send aria-hidden size={18} />{t('reminders.next', { nom: suivante.nom_famille, n: ouverts.size + 1, total: avecContact.length })}
              </a>
            ) : avecContact.length > 0 && (
              <p className="rounded-xl bg-success-soft p-3 text-center text-sm font-medium text-success">{t('reminders.allOpened', { n: ouverts.size })}</p>
            )}
            <div className="space-y-2">
              {choisies.map((f) => {
                const texte = texteRelance(f, parametres)
                const href = channelHref(channel, { tel: f.resp1_tel ?? f.resp2_tel ?? '', email: emailsRelance(f) }, `${etablissement} — cotisation`, texte)
                const Icon = channel === 'whatsapp' ? MessageCircle : channel === 'sms' ? MessageSquare : Mail
                return href ? (
                  <a key={f.family_id} href={href} target="_blank" rel="noreferrer" onClick={() => { setOuverts((s) => new Set(s).add(f.family_id)); setApercu(f.family_id) }}
                    aria-label={`${t('reminders.open')} — ${f.resp1_nom || f.nom_famille} ${f.resp1_prenom}`}
                    className="pressable flex min-h-14 items-center gap-3 rounded-xl bg-surface-2 px-3 py-2 text-sm hover:bg-primary-soft">
                    <Icon aria-hidden size={20} className="shrink-0 text-primary" />
                    <span className="min-w-0 flex-1">
                      <span className="block text-base"><span className="font-semibold">{f.resp1_nom || f.nom_famille}</span> {f.resp1_prenom}</span>
                      <span className="block text-muted italic">{resumeRelance(f)}</span>
                    </span>
                    {ouverts.has(f.family_id) ? <Check aria-hidden size={16} className="text-success" /> : <ExternalLink aria-hidden size={16} className="text-muted" />}
                  </a>
                ) : <div key={f.family_id} className="flex min-h-12 items-center rounded-xl px-3 text-sm text-muted">{f.nom_famille} — {t('reminders.noEmail')}</div>
              })}
            </div>
          </section>
        )}
      </div>
    </div>
  )
}
