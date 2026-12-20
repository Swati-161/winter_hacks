import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { useApp } from './app/AppContext'
import { AppProvider } from './app/AppProvider'
import { homeByRole } from './app/roles'
import { ToastProvider } from './app/ToastProvider'
import { FoodAccent } from './components/FoodAccent'
import { Layout } from './components/Layout'
import { RoleGate } from './components/RoleGate'
import { CommandCentrePage } from './pages/CommandCentrePage'
import { DonationDetailPage } from './pages/DonationDetailPage'
import { DonorPage } from './pages/DonorPage'
import { EntryPage } from './pages/EntryPage'
import { NewDonationPage } from './pages/NewDonationPage'
import { NgoPage } from './pages/NgoPage'
import { RegistrationPage } from './pages/RegistrationPage'
import { RegistrationRequestsPage } from './pages/RegistrationRequestsPage'
import { VolunteerPage } from './pages/VolunteerPage'

function Home() {
  const { persona, session, entryMode } = useApp()
  if (!session && !entryMode) return <EntryPage />
  if (!session && entryMode === 'admin') return <Navigate to="/admin" replace />
  if (!session && entryMode === 'demo') {
    return <Navigate to={homeByRole[persona.role === 'admin' ? 'donor' : persona.role]} replace />
  }
  return <Navigate to={homeByRole[persona.role]} replace />
}

/** An account without a role can only use the registration pages. */
function NeedsRole({ children }: { children: React.ReactNode }) {
  const { needsRole } = useApp()
  const { pathname } = useLocation()
  if (needsRole && pathname !== '/register' && pathname !== '/signin') return <Navigate to="/register" replace />
  return children
}

/** Visitors who have not signed in or chosen demo mode or the admin view start on the entry page. */
function EntryGuard({ children }: { children: React.ReactNode }) {
  const { session, entryMode, persona } = useApp()
  const { pathname } = useLocation()
  const openWithoutChoice = pathname === '/' || pathname === '/signin' || pathname === '/register'
  if (!session && !entryMode && !openWithoutChoice) return <Navigate to="/" replace />
  if (!session && entryMode === 'demo' && (pathname === '/admin' || pathname.startsWith('/admin/'))) {
    return <Navigate to={homeByRole[persona.role === 'admin' ? 'donor' : persona.role]} replace />
  }
  if (!session && entryMode === 'admin' && ['/donor', '/donor/new', '/ngo', '/volunteer'].includes(pathname)) {
    return <Navigate to="/admin" replace />
  }
  return children
}

export default function App() {
  return (
    <AppProvider>
      {/* Here rather than in Layout, which the entry page doesn't use. */}
      <FoodAccent />
      <ToastProvider>
        <BrowserRouter>
          <NeedsRole>
            <EntryGuard>
              <Routes>
                <Route path="/" element={<Home />} />
                <Route path="/signin" element={<Layout accountOnly><RegistrationPage mode="signin" /></Layout>} />
                <Route path="/register" element={<Layout accountOnly><RegistrationPage mode="register" /></Layout>} />
                <Route element={<Layout />}>
                  <Route path="/donor" element={<RoleGate role="donor"><DonorPage /></RoleGate>} />
                  <Route path="/donor/new" element={<RoleGate role="donor"><NewDonationPage /></RoleGate>} />
                  <Route
                    path="/donor/donations/:donationId"
                    element={
                      <RoleGate role="donor" alsoAllow={['admin']}>
                        <DonationDetailPage />
                      </RoleGate>
                    }
                  />
                  <Route path="/ngo" element={<RoleGate role="ngo"><NgoPage /></RoleGate>} />
                  <Route path="/volunteer" element={<RoleGate role="volunteer"><VolunteerPage /></RoleGate>} />
                  <Route path="/admin" element={<RoleGate role="admin"><CommandCentrePage /></RoleGate>} />
                  <Route path="/admin/registrations" element={<RoleGate role="admin"><RegistrationRequestsPage /></RoleGate>} />
                  <Route path="/impact" element={<Navigate to="/" replace />} />
                  <Route path="/demo" element={<Navigate to="/" replace />} />
                  <Route path="*" element={<Home />} />
                </Route>
              </Routes>
            </EntryGuard>
          </NeedsRole>
        </BrowserRouter>
      </ToastProvider>
    </AppProvider>
  )
}
