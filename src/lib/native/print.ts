import { Capacitor, registerPlugin } from '@capacitor/core'

/** Plugin Android maison (ImpressionPlugin.java) : la WebView ignore window.print(). */
const Impression = registerPlugin<{ imprimer(o: { titre: string }): Promise<void> }>('Impression')

/**
 * Imprime la page affichée (le CSS @media print choisit la zone : fiche A4, reçu…).
 * Navigateur : boîte d'impression habituelle. Appli Android : service d'impression du téléphone
 * (imprimante ou « Enregistrer au format PDF »).
 */
export async function imprimer(titre: string): Promise<void> {
  if (!Capacitor.isNativePlatform()) { window.print(); return }
  if (!Capacitor.isPluginAvailable('Impression')) {
    throw new Error('Impression indisponible dans cette version de l’appli : installez la dernière version (menu Profil → Télécharger l’appli) ou ouvrez le site dans un navigateur.')
  }
  await Impression.imprimer({ titre })
}
