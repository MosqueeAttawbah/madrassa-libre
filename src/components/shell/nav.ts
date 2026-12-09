import type { LucideIcon } from 'lucide-react'
import {
  Banknote, BookOpen, Building2, ClipboardList, CalendarCheck, CalendarClock, CheckCheck, ClipboardCheck, Coins, Eye, FileSpreadsheet, GraduationCap, House, KeyRound,
  LayoutDashboard, MessageSquareText, NotebookPen, School, Send, ShieldCheck, UserRound, Users, Wallet,
} from 'lucide-react'
import type { I18nKey } from '../../lib/i18n'
import type { Role, Whoami } from '../../lib/types'

export interface NavItem { to: string; label: I18nKey; icon: LucideIcon; badge?: 'pending' | 'suivi' }

/** Onglets principaux (barre du bas sur mobile, 5 maximum). */
export const NAV: Record<Role, NavItem[]> = {
  professeur: [
    // Une seule entrée : la liste des classes ouvre directement l'appel
    { to: '/classes', label: 'nav.classesRollCall', icon: ClipboardCheck },
    { to: '/grades', label: 'nav.grades', icon: NotebookPen },
    { to: '/requests', label: 'nav.requests', icon: Send },
    { to: '/planning', label: 'nav.planning', icon: CalendarClock },
  ],
  famille: [
    { to: '/home', label: 'nav.home', icon: House },
    { to: '/attendance', label: 'nav.attendance', icon: CalendarCheck },
    { to: '/grades', label: 'nav.grades', icon: BookOpen },
    { to: '/tuition', label: 'nav.tuition', icon: Wallet },
    { to: '/profile', label: 'nav.profile', icon: UserRound },
  ],
  secretariat: [
    { to: '/payments', label: 'nav.payments', icon: Banknote },
    { to: '/families', label: 'nav.families', icon: Users },
    { to: '/students', label: 'nav.students', icon: GraduationCap },
    { to: '/reminders', label: 'nav.reminders', icon: MessageSquareText },
    { to: '/validation', label: 'nav.validation', icon: CheckCheck, badge: 'pending' },
  ],
  admin: [
    { to: '/overview', label: 'nav.overview', icon: LayoutDashboard },
    { to: '/validation', label: 'nav.validation', icon: CheckCheck, badge: 'pending' },
    { to: '/users', label: 'nav.users', icon: KeyRound },
    { to: '/impersonate', label: 'nav.impersonate', icon: Eye },
  ],
}

/** Vie scolaire : directeur et adjoints (validation des demandes des professeurs, écarts d'appel). */
export const SUIVI: NavItem = { to: '/suivi', label: 'nav.schoolLife', icon: ShieldCheck, badge: 'suivi' }

/** Onglets de l'utilisateur : le directeur et ses adjoints ont en plus l'onglet « Vie scolaire ». */
export const navItems = (me: Whoami): NavItem[] =>
  me.role === 'professeur' && me.direction ? [...NAV.professeur, SUIVI] : NAV[me.role]

/** Barre latérale admin : groupe « Administration ». */
export const ADMIN_MANAGEMENT: NavItem[] = [
  { to: '/families', label: 'nav.families', icon: Users },
  { to: '/students', label: 'nav.students', icon: GraduationCap },
  { to: '/inscriptions', label: 'nav.inscriptions', icon: ClipboardList },
  { to: '/manage/classes', label: 'nav.manageClasses', icon: School },
  { to: '/settings', label: 'nav.settings', icon: Coins },
  { to: '/structure', label: 'nav.structure', icon: Building2 },
  { to: '/import', label: 'nav.import', icon: FileSpreadsheet },
  { to: '/planning', label: 'nav.planningAdmin', icon: CalendarClock },
]

/** Barre latérale admin : groupe « Secrétariat ». */
export const ADMIN_EXTRA: NavItem[] = [
  { to: '/payments', label: 'nav.payments', icon: Banknote },
  { to: '/reminders', label: 'nav.reminders', icon: MessageSquareText },
  { to: '/classes', label: 'nav.rollCall', icon: ClipboardCheck },
  SUIVI,
]

export const HOME: Record<Role, string> = {
  professeur: '/classes', famille: '/home', secretariat: '/payments', admin: '/overview',
}
