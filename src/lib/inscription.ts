import { t } from './i18n'
import type { InscriptionResultat } from './types'

/** Message affiché au professeur après un ajout / déplacement depuis l'appel. */
export const messageInscription = (r: InscriptionResultat) =>
  r.action === 'DEJA' ? t('enroll.already2', { eleve: r.eleve })
    : r.action === 'DEPLACE' ? t('enroll.moved', { eleve: r.eleve, anciennes: r.anciennes ?? '' })
    : t('enroll.added', { eleve: r.eleve })
