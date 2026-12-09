import { useEffect, type ReactNode } from 'react'
import { BrowserRouter, Navigate, Outlet, Route, Routes } from 'react-router-dom'
import useSWR, { SWRConfig } from 'swr'
import { USE_MOCKS } from './lib/env'
import { supabase } from './lib/supabase'
import { ChangerMdpPage } from './pages/ChangerMdpPage'
import { DoubleAuthPage } from './pages/DoubleAuthPage'
import { AuthProvider, useAuth } from './auth/AuthProvider'
import { ChildProvider } from './components/family/ChildContext'
import { AppShell } from './components/shell/AppShell'
import { HOME } from './components/shell/nav'
import { Button } from './components/ui/Button'
import { ToastProvider } from './components/ui/Toast'
import { t } from './lib/i18n'
import { hideSplash } from './lib/native/init'
import type { Role } from './lib/types'
import Login from './pages/Login'
import { ImpersonatePage, OverviewPage, ValidationPage } from './pages/admin/AdminPages'
import { ImportPage } from './pages/admin/ImportPage'
import { AccountsPage, ManageClassesPage, SettingsPage, StudentsPage } from './pages/admin/ManagementPages'
import StructurePage from './pages/admin/StructurePage'
import { FamilyAttendancePage, FamilyGradesPage, FamilyHomePage, FamilyProfilePage, FamilyTuitionPage } from './pages/family/FamilyPages'
import { FamiliesPage, FamilyDetailPage, PaymentsPage, RemindersPage } from './pages/secretariat/SecretariatPages'
import ClassPickerPage from './pages/teacher/ClassPickerPage'
import ClassesPage from './pages/teacher/ClassesPage'
import GradesPage from './pages/teacher/GradesPage'
import BulletinsPage from './pages/teacher/BulletinsPage'
import FeuilleAppelPage from './pages/teacher/FeuilleAppelPage'
import MissingInfoPage from './pages/teacher/MissingInfoPage'
import PlanningPage from './pages/teacher/PlanningPage'
import RequestsPage from './pages/teacher/RequestsPage'
import RollCallPage from './pages/teacher/RollCallPage'
import SchoolLifePage from './pages/teacher/SchoolLifePage'
import ReglementPage from './pages/ReglementPage'
import AProposPage from './pages/AProposPage'
import FichePage from './pages/secretariat/FichePage'
import ValiderSuppressionPage from './pages/ValiderSuppressionPage'
import InscriptionsPage from './pages/InscriptionsPage'

function Only({ roles, children }: { roles: Role[]; children?: ReactNode }) {
  const { me } = useAuth()
  if (!me || !roles.includes(me.role)) return <Navigate to="/" replace />
  return <>{children ?? <Outlet />}</>
}

function FamilyArea() {
  return <Only roles={['famille']}><ChildProvider><Outlet /></ChildProvider></Only>
}

/** /grades : saisie pour l'enseignant, consultation pour la famille. */
function GradesRoute() {
  const { me } = useAuth()
  if (me?.role === 'famille') return <ChildProvider><FamilyGradesPage /></ChildProvider>
  return <Only roles={['professeur', 'admin']}><ClassPickerPage target="grades" /></Only>
}

function Root() {
  const { status, me, mfa, refresh, signOut } = useAuth()
  useEffect(() => { if (status !== 'loading') hideSplash() }, [status])
  // Première connexion : mot de passe provisoire à remplacer (compte réel, jamais en mode test)
  const { data: mdpAChanger, mutate: majMdp } = useSWR(
    !USE_MOCKS && status === 'ready' && me && !me.impersonating ? ['mdp-a-changer', me.real_id] : null,
    async () => (await supabase.rpc('doit_changer_mdp')).data === true)

  if (status === 'loading') {
    return <div className="motif grid min-h-dvh place-items-center bg-primary"><img src="/icon.svg" alt={t('common.loading')} className="h-20 w-20 animate-pulse rounded-3xl" /></div>
  }
  // Lien reçu par e-mail (validation d'une suppression de paiement) : accessible sans connexion
  if (window.location.pathname === '/valider-suppression') return <ValiderSuppressionPage />
  if (status === 'signedOut') return <Login />
  if (status === 'mfa' && mfa) return <DoubleAuthPage mode={mfa} onFait={() => void refresh()} />
  if (status === 'noProfile' || !me) {
    return (
      <main className="grid min-h-dvh place-items-center p-6 text-center">
        <div className="space-y-4">
          <p>{t('login.notConfigured')}</p>
          <Button variant="secondary" onClick={() => void signOut()}>{t('common.signOut')}</Button>
        </div>
      </main>
    )
  }

  if (mdpAChanger) return <ChangerMdpPage onFait={() => void majMdp(false, { revalidate: false })} />

  const staffTeacher: Role[] = ['professeur', 'admin']
  const staff: Role[] = ['secretariat', 'admin']
  return (
    <AppShell>
      <Routes>
        <Route path="/" element={<Navigate to={HOME[me.role]} replace />} />

        <Route element={<Only roles={staffTeacher} />}>
          <Route path="/classes" element={<ClassesPage />} />
          {/* La page d'une classe est l'appel (onglets « Classes » et « Appel » réunis) */}
          <Route path="/classes/:classId" element={<RollCallPage />} />
          <Route path="/classes/:classId/roll-call" element={<RollCallPage />} />
          <Route path="/classes/:classId/grades" element={<GradesPage />} />
          <Route path="/classes/:classId/bulletins" element={<BulletinsPage />} />
          <Route path="/classes/:classId/feuille-appel" element={<FeuilleAppelPage />} />
          <Route path="/infos-manquantes" element={<MissingInfoPage />} />
          <Route path="/planning" element={<PlanningPage />} />
          <Route path="/roll-call" element={<Navigate to="/classes" replace />} />
          <Route path="/requests" element={<RequestsPage />} />
          <Route path="/suivi" element={<SchoolLifePage />} />
        </Route>
        <Route path="/grades" element={<GradesRoute />} />
        <Route path="/reglement" element={<ReglementPage />} />
        <Route path="/plus" element={<AProposPage />} />
        {/* Inscriptions : secrétariat, administration et direction (la page vérifie, la base aussi) */}
        <Route path="/inscriptions" element={me.role === 'admin' || me.role === 'secretariat' || (me.role === 'professeur' && me.direction) ? <InscriptionsPage /> : <Navigate to="/" replace />} />

        <Route element={<FamilyArea />}>
          <Route path="/home" element={<FamilyHomePage />} />
          <Route path="/attendance" element={<FamilyAttendancePage />} />
          <Route path="/tuition" element={<FamilyTuitionPage />} />
          <Route path="/profile" element={<FamilyProfilePage />} />
        </Route>

        <Route element={<Only roles={staff} />}>
          <Route path="/payments" element={<PaymentsPage />} />
          <Route path="/families" element={<FamiliesPage />} />
          <Route path="/families/:familyId" element={<FamilyDetailPage />} />
          <Route path="/families/:familyId/fiche" element={<FichePage />} />
          <Route path="/reminders" element={<RemindersPage />} />
          <Route path="/students" element={<StudentsPage />} />
          <Route path="/manage/classes" element={<ManageClassesPage />} />
          {/* Le secrétariat valide les demandes des professeurs (la base filtre le reste) */}
          <Route path="/validation" element={<ValidationPage />} />
        </Route>

        <Route element={<Only roles={['admin']} />}>
          <Route path="/overview" element={<OverviewPage />} />
          <Route path="/users" element={<AccountsPage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="/structure" element={<StructurePage />} />
          <Route path="/import" element={<ImportPage />} />
          <Route path="/impersonate" element={<ImpersonatePage />} />
        </Route>

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </AppShell>
  )
}

export default function App() {
  return (
    <SWRConfig value={{ revalidateOnFocus: true, keepPreviousData: true, errorRetryCount: 2 }}>
      <ToastProvider>
        <AuthProvider>
          <BrowserRouter>
            <Root />
          </BrowserRouter>
        </AuthProvider>
      </ToastProvider>
    </SWRConfig>
  )
}
