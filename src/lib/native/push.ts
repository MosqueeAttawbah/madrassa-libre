import { Capacitor } from '@capacitor/core'
import { PushNotifications } from '@capacitor/push-notifications'
import { PUSH_ENABLED, USE_MOCKS } from '../env'
import { supabase } from '../supabase'

/**
 * Notifications push (Firebase Cloud Messaging, gratuit) — application Android uniquement.
 * Le jeton de l'appareil est associé au compte connecté (RPC enregistrer_appareil) ; les notifications
 * (absence, paiement reçu) sont générées par la base et envoyées par la fonction Edge « envoyer-notifications ».
 * Nécessite android/app/google-services.json (voir docs/NOTIFICATIONS_PUSH.md) : sans ce fichier, rien n'est activé.
 */
let jetonCourant: string | null = null
let installe = false

export async function activerPush(ouvrir: (lien: string) => void) {
  if (!Capacitor.isNativePlatform() || USE_MOCKS || !PUSH_ENABLED || installe) return
  try {
    let perm = await PushNotifications.checkPermissions()
    if (perm.receive === 'prompt') perm = await PushNotifications.requestPermissions()   // Android 13+ : demande explicite
    if (perm.receive !== 'granted') return
    installe = true
    await PushNotifications.createChannel({ id: 'madrassa', name: 'Madrassa', description: 'Absences et paiements', importance: 4, visibility: 1 })
    await PushNotifications.addListener('registration', ({ value }) => {
      jetonCourant = value
      void supabase.rpc('enregistrer_appareil', { p_token: value, p_plateforme: 'android' })
    })
    await PushNotifications.addListener('pushNotificationActionPerformed', (a) => {
      const lien = (a.notification.data as { lien?: string } | undefined)?.lien
      if (lien?.startsWith('/')) ouvrir(lien)
    })
    await PushNotifications.register()
  } catch (e) {
    console.warn('Notifications push indisponibles', e)   // ex. google-services.json absent
  }
}

/** À la déconnexion : le téléphone ne reçoit plus les notifications de ce compte. */
export async function desactiverPush() {
  if (!jetonCourant) return
  await supabase.rpc('oublier_appareil', { p_token: jetonCourant }).then(() => undefined, () => undefined)
}