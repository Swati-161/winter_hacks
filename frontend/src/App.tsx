import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { useApp } from './app/AppContext'
import { AppProvider } from './app/AppProvider'
import { homeByRole } from './app/roles'
import { ToastProvider } from './app/ToastProvider'
import { Layout } from './components/Layout'
import { RoleGate } from './components/RoleGate'
import { DonationDetailPage } from './pages/DonationDetailPage'
import { DonorPage } from './pages/DonorPage'
import { ImpactPage } from './pages/ImpactPage'
import { NewDonationPage } from './pages/NewDonationPage'
import { NgoPage } from './pages/NgoPage'
import { VolunteerPage } from './pages/VolunteerPage'

function Home() {
  const { persona } = useApp()
  return <Navigate to={homeByRole[persona.role]} replace />
}

export default function App() {
  return (
    <AppProvider>
      <ToastProvider>
        <BrowserRouter>
          <Routes>
            <Route element={<Layout />}>
              <Route path="/donor" element={<RoleGate role="donor"><DonorPage /></RoleGate>} />
              <Route path="/donor/new" element={<RoleGate role="donor"><NewDonationPage /></RoleGate>} />
              <Route
                path="/donor/donations/:donationId"
                element={<RoleGate role="donor"><DonationDetailPage /></RoleGate>}
              />
              <Route path="/ngo" element={<RoleGate role="ngo"><NgoPage /></RoleGate>} />
              <Route path="/volunteer" element={<RoleGate role="volunteer"><VolunteerPage /></RoleGate>} />
              <Route path="/impact" element={<ImpactPage />} />
              <Route path="*" element={<Home />} />
            </Route>
          </Routes>
        </BrowserRouter>
      </ToastProvider>
    </AppProvider>
  )
}
