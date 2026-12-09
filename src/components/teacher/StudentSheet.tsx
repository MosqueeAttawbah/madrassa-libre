import { CircleAlert, Mail, MapPin, PencilLine, Send } from 'lucide-react'
import { formatDate } from '../../lib/format'
import { genreClass } from '../../lib/genre'
import { t } from '../../lib/i18n'
import type { RosterEntry } from '../../lib/types'
import { ImportantInfoNote } from '../shared/ImportantInfo'
import { BottomSheet } from '../ui/BottomSheet'
import { Button } from '../ui/Button'
import { inputClass } from '../ui/Field'
import { CallParentButton } from './CallParentButton'
import { IncidentsSection } from './IncidentsSection'
import { sansNumero } from './MissingPhone'

/**
 * Fiche élève (bottom sheet) : fiche famille complète (responsables, adresse, e-mail), appel et WhatsApp,
 * remarque de séance, demande de changement. `messageAbsence` préremplit WhatsApp si l'élève est absent.
 */
export function StudentSheet({ student, open, onOpenChange, remarque, onRemarque, onRequest, onEdit, onMissingPhone, messageAbsence, classId }: {
  student: RosterEntry | null
  open: boolean
  onOpenChange: (o: boolean) => void
  remarque?: string
  onRemarque?: (v: string) => void
  onRequest: () => void
  onEdit?: () => void
  onMissingPhone?: () => void
  messageAbsence?: (prenomParent: string | null) => string
  classId?: string
}) {
  const f = student?.family
  const autre = (nom: string | null | undefined) => (nom && nom !== f?.nom_famille ? nom : null)
  return (
    <BottomSheet open={open} onOpenChange={onOpenChange}
      title={student ? `${student.prenom} ${student.nom}` : ''} titleClass={genreClass(student?.genre)}
      titleExtra={student && (student.genre || student.date_naissance) && (
        <>{student.genre && <span className={genreClass(student.genre)}>{student.genre}</span>}
          {student.date_naissance && <span className="ms-1.5 font-normal text-muted">{student.genre === 'F' ? 'née' : student.genre === 'M' ? 'né' : 'né(e)'} le {formatDate(student.date_naissance)}</span>}</>
      )}
      description={f ? `Famille ${f.nom_famille}${f.code_famille ? ` · ${f.code_famille}` : ''}` : t('admin.students.noFamily')}>
      {student && (
        <div className="space-y-3">
          <ImportantInfoNote texte={student.infos_importantes} />
          {sansNumero(student) && (
            <button type="button" onClick={onMissingPhone} disabled={!onMissingPhone}
              className="pressable flex w-full gap-3 rounded-2xl bg-danger-soft p-3 text-start text-sm">
              <CircleAlert aria-hidden size={22} className="mt-0.5 shrink-0 text-danger" />
              <span><span className="block font-semibold">{t('missingPhone.title')}</span>{t('missingPhone.ask')}</span>
            </button>
          )}
          {f?.resp1_tel && <CallParentButton prenom={f.resp1_prenom} nom={autre(f.resp1_nom)} lien={f.resp1_lien} precision={f.resp1_lien_precision} tel={f.resp1_tel} message={messageAbsence?.(f.resp1_prenom)} />}
          {f?.resp2_tel && <CallParentButton prenom={f.resp2_prenom} nom={autre(f.resp2_nom)} lien={f.resp2_lien} precision={f.resp2_lien_precision} tel={f.resp2_tel} message={messageAbsence?.(f.resp2_prenom)} />}
          {f?.tel_domicile && <CallParentButton prenom="Domicile" nom={null} lien={null} tel={f.tel_domicile} />}
          {(f?.adresse_postale || f?.email_principal) && (
            <div className="space-y-1.5 rounded-2xl bg-surface-2 p-3 text-sm">
              {f.adresse_postale && <p className="flex gap-2"><MapPin aria-hidden size={16} className="mt-0.5 shrink-0 text-muted" />{f.adresse_postale}</p>}
              {f.email_principal && !f.email_principal.endsWith('.invalid') && (
                <a href={`mailto:${f.email_principal}`} className="flex gap-2 text-primary"><Mail aria-hidden size={16} className="mt-0.5 shrink-0" />{f.email_principal}</a>
              )}
            </div>
          )}
          {onRemarque && (
            <input value={remarque ?? ''} onChange={(e) => onRemarque(e.target.value)} placeholder={t('teacher.note')}
              aria-label={t('teacher.note')} className={inputClass} />
          )}
          {onEdit && <Button variant="secondary" block onClick={onEdit}><PencilLine aria-hidden size={16} />{t('editFiche.button')}</Button>}
          <Button variant="secondary" block onClick={onRequest}><Send aria-hidden size={16} />{t('teacher.requestChange')}</Button>
          <IncidentsSection studentId={student.id} classId={classId} />
        </div>
      )}
    </BottomSheet>
  )
}
