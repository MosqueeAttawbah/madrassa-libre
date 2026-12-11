/**
 * Informations sur le projet lui-même (identiques pour toutes les structures qui utilisent l'application).
 * Les dons vont à la mosquée qui met l'application à disposition, pas à la structure qui l'utilise.
 */
export const PROJET = {
  nom: 'Madrassa',
  /** Volontairement anonyme : ni le nom de la mosquée ni celui de l'association n'apparaissent dans l'appli. */
  beneficiaireDon: 'une mosquée',
  /** Dons par HelloAsso : aucun frais prélevé à l'association (HelloAsso propose au donateur une contribution facultative). */
  lienDon: 'https://www.helloasso.com/associations/association-cultuelle-musulmane-vendomoise/formulaires/8',
  /** Lien PayPal de la mosquée (paypal.me/… ou bouton de don) ; vide = bouton masqué. */
  lienPaypal: '',
  depot: 'https://github.com/MosqueeAttawbah/madrassa-libre',
  licence: 'GNU AGPL v3',
  lienLicence: 'https://www.gnu.org/licenses/agpl-3.0.fr.html',
}

/** Logiciels libres sur lesquels repose l'application. */
export const CREDITS: [string, string, string][] = [
  ['React', 'interface', 'https://react.dev'],
  ['Vite', 'construction du site', 'https://vite.dev'],
  ['Tailwind CSS', 'mise en forme', 'https://tailwindcss.com'],
  ['Supabase', 'base de données et comptes', 'https://supabase.com'],
  ['Capacitor', 'application Android', 'https://capacitorjs.com'],
  ['Capgo', 'mises à jour de l\'application', 'https://capgo.app'],
  ['Lucide', 'icônes', 'https://lucide.dev'],
  ['Inter', 'police de caractères', 'https://rsms.me/inter/'],
  ['React Router, React Hook Form, Zod, SWR, Vaul, date-fns', 'briques techniques', 'https://github.com'],
  ['SheetJS', 'import et export Excel', 'https://sheetjs.com'],
]
