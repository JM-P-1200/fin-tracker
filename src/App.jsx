import { Navigate, Route, Routes } from 'react-router-dom'
import { isSupabaseConfigured } from './lib/supabase'
import { AuthProvider, useAuth } from './context/AuthContext'
import { DataProvider } from './context/DataContext'
import { useData } from './context/DataContext'
import Layout from './components/Layout'
import LoginPage from './pages/LoginPage'
import DashboardPage from './pages/DashboardPage'
import ReceiptsPage from './pages/ReceiptsPage'
import PeoplePage from './pages/PeoplePage'
import PersonDetailPage from './pages/PersonDetailPage'
import TransactionsPage from './pages/TransactionsPage'
import ImportExportPage from './pages/ImportExportPage'
import ComingSoonPage from './pages/ComingSoonPage'
import SettingsPage from './pages/SettingsPage'
import ResetPasswordPage from './pages/ResetPasswordPage'
import ProjectsPage from './pages/ProjectsPage'

function SetupNotice() {
  return (
    <div className="flex min-h-screen items-center justify-center p-6">
      <div className="max-w-xl rounded-xl border border-amber-300 bg-amber-50 p-6 text-amber-900">
        <h1 className="mb-2 text-lg font-semibold">Supabase is not configured</h1>
        <p className="text-sm leading-6">
          Copy <code className="rounded bg-amber-100 px-1">.env.example</code> to{' '}
          <code className="rounded bg-amber-100 px-1">.env</code>, fill in{' '}
          <code className="rounded bg-amber-100 px-1">VITE_SUPABASE_URL</code> and{' '}
          <code className="rounded bg-amber-100 px-1">VITE_SUPABASE_ANON_KEY</code> from your
          Supabase project settings, then restart the dev server. See the README for the full
          setup guide (database schema + storage bucket).
        </p>
      </div>
    </div>
  )
}

function AppRoutes() {
  const { session, loading, recoveryMode } = useAuth()

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center text-stone-500">
        Loading…
      </div>
    )
  }

  if (recoveryMode && session) return <ResetPasswordPage />
  if (!session) return <LoginPage />

  return (
    <DataProvider>
      <AuthenticatedRoutes />
    </DataProvider>
  )
}

function AuthenticatedRoutes() {
  const { loading, isManagedUser, isDelegatedAdmin, managedPerson, access } = useData()

  if (loading) {
    return <div className="flex min-h-screen items-center justify-center text-stone-500">Loading…</div>
  }

  const home = isManagedUser ? `/people/${managedPerson.id}` : '/'
  return (
    <Layout>
      <Routes>
        {!isManagedUser && <Route path="/" element={<DashboardPage />} />}
        {(!isManagedUser || (access.enabled && access.scanReceipts)) && <Route path="/receipts" element={<ReceiptsPage />} />}
        {(!isManagedUser || (isDelegatedAdmin && access.enabled)) && <Route path="/people" element={<PeoplePage />} />}
        <Route path="/people/:id" element={<PersonDetailPage />} />
        {!isManagedUser && <Route path="/transactions" element={<TransactionsPage />} />}
        {!isManagedUser && <Route path="/projects" element={<ProjectsPage />} />}
        {!isManagedUser && <Route path="/import-export" element={<ImportExportPage />} />}
        {!isManagedUser && <Route path="/coming-soon" element={<ComingSoonPage />} />}
        <Route path="/finance-settings" element={<SettingsPage />} />
        <Route path="/settings" element={<Navigate to="/finance-settings" replace />} />
        <Route path="*" element={<Navigate to={home} replace />} />
      </Routes>
    </Layout>
  )
}

export default function App() {
  if (!isSupabaseConfigured) return <SetupNotice />
  return (
    <AuthProvider>
      <AppRoutes />
    </AuthProvider>
  )
}
