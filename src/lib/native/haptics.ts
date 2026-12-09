import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics'

/** Retours haptiques ; silencieux si non disponibles (navigateur desktop). */
const safe = (fn: () => Promise<void>) => () => { fn().catch(() => undefined) }

export const haptic = {
  tap: safe(() => Haptics.impact({ style: ImpactStyle.Light })),
  select: safe(() => Haptics.selectionChanged()),
  success: safe(() => Haptics.notification({ type: NotificationType.Success })),
  warning: safe(() => Haptics.notification({ type: NotificationType.Warning })),
  error: safe(() => Haptics.notification({ type: NotificationType.Error })),
}
