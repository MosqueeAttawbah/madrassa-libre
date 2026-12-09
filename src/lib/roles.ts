import { t } from './i18n'
import type { Direction, Role } from './types'

/** Libellé du rôle : un professeur de la direction est affiché « Directeur » ou « Directeur adjoint ». */
export function libelleRole(p: { role: Role; direction?: Direction | null }): string {
  if (p.role === 'professeur' && p.direction) return p.direction === 'DIRECTEUR' ? 'Directeur' : 'Directeur adjoint'
  return t(`roles.${p.role}`)
}
