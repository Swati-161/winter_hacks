import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useApp } from '../app/AppContext'
import { homeByRole } from '../app/roles'
import { ImpactNumbers } from '../components/ImpactNumbers'
import { buttonClass } from '../components/ui/buttonClass'
import { Card } from '../components/ui/card'
import { Eyebrow } from '../components/ui/eyebrow'

/** First page of the site: sign in, register, open demo mode, or open the admin view. */
export function EntryPage() {
  const { enterDemo, enterAdmin, entryMode, persona } = useApp()
  const demoHome = homeByRole[persona.role === 'admin' ? 'donor' : persona.role]
  const navigate = useNavigate()
  const [destination, setDestination] = useState<string | null>(null)

  // Move on only after the chosen mode is saved, so the route guard sees it.
  useEffect(() => {
    if (destination && entryMode) void navigate(destination)
  }, [destination, entryMode, navigate])

  return (
    <main className="mx-auto flex min-h-dvh max-w-5xl flex-col justify-center px-4 py-12">
      <div className="mb-8 text-center">
        <Eyebrow>Surplus food redistribution</Eyebrow>
        <h1 className="font-heading text-5xl leading-tight font-extrabold tracking-[-0.02em] md:text-7xl">FeastForward</h1>
        <p className="mx-auto mt-4 max-w-xl text-muted md:text-lg">
          Offer surplus food from events to nearby NGOs, and follow it until it is delivered.
        </p>
      </div>

      <ImpactNumbers />

      <div className="mt-10 grid gap-5 md:grid-cols-2">
        <Card className="grid content-start gap-4">
          <h2 className="text-2xl font-bold">Your account</h2>
          <p className="text-muted">Sign in to your FeastForward account, or register if you are new.</p>
          <div className="flex flex-wrap gap-3">
            <Link to="/signin" className={buttonClass('primary')}>
              Sign in
            </Link>
            <Link to="/register" className={buttonClass('outline')}>
              Register
            </Link>
          </div>
        </Card>

        <Card className="grid content-start gap-4">
          <h2 className="text-2xl font-bold">Demo mode</h2>
          <p className="text-muted">
            Explore the app with synthetic seed data. Use the dropdown at the top to switch between donor, NGO, and volunteer accounts.
          </p>
          <button
            type="button"
            className={buttonClass('primary', 'justify-self-start')}
            onClick={() => {
              setDestination(demoHome)
              enterDemo()
            }}
          >
            Demo mode
          </button>
        </Card>
      </div>

      <div className="mt-8 text-center">
        <button
          type="button"
          className={buttonClass('outline')}
          onClick={() => {
            setDestination('/admin')
            enterAdmin()
          }}
        >
          View as admin
        </button>
        <p className="mt-2 text-sm text-muted">For FeastForward staff who review registration requests and oversee donations.</p>
      </div>

    </main>
  )
}
