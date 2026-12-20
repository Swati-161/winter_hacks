import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { useApp } from './app/AppContext'
import { AppProvider } from './app/AppProvider'
import { homeByRole } from './app/roles'
import { ToastProvider } from './app/ToastProvider'
import { Layout } from './components/Layout'
import { RoleGate } from './components/RoleGate'
import { CommandCentrePage } from './pages/CommandCentrePage'
import { DonationDetailPage } from './pages/DonationDetailPage'
import { DonorPage } from './pages/DonorPage'
import { ImpactPage } from './pages/ImpactPage'
import { NewDonationPage } from './pages/NewDonationPage'
import { NgoPage } from './pages/NgoPage'
import { RegistrationPage } from './pages/RegistrationPage'
import { RegistrationRequestsPage } from './pages/RegistrationRequestsPage'
import { VolunteerPage } from './pages/VolunteerPage'

function Home() {
  const { persona } = useApp()
  return <Navigate to={homeByRole[persona.role]} replace />
}

/** An account without a role can only use the registration pages. */
function NeedsRole({ children }: { children: React.ReactNode }) {
  const { needsRole } = useApp()
  const { pathname } = useLocation()
  if (needsRole && pathname !== '/register' && pathname !== '/signin') return <Navigate to="/register" replace />
  return children
}

export default function App() {
  return (
    <AppProvider>
      <ToastProvider>
        <BrowserRouter>
          <NeedsRole>
            <Routes>
              <Route element={<Layout />}>
                <Route path="/register" element={<RegistrationPage mode="register" />} />
                <Route path="/signin" element={<RegistrationPage mode="signin" />} />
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
                <Route path="/impact" element={<ImpactPage />} />
                <Route path="*" element={<Home />} />
              </Route>
            </Routes>
          </NeedsRole>
        </BrowserRouter>
      </ToastProvider>
    </AppProvider>
  )
}
