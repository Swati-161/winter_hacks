import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { getStats, USE_MOCKS, type Stats } from '../api'
import { useApp } from '../app/AppContext'
import { homeByRole } from '../app/roles'
import { ImpactNumbers } from '../components/ImpactNumbers'
import { Plates } from '../components/Plates'
import { Reveal } from '../components/Reveal'
import { Wordmark } from '../components/Wordmark'
import { Arrow } from '../components/ui/arrow'
import { Badge } from '../components/ui/badge'
import { buttonClass } from '../components/ui/buttonClass'
import { Card } from '../components/ui/card'
import { Eyebrow } from '../components/ui/eyebrow'
import { formatAgo, formatDateTime } from '../lib/format'

const RECENT_LIMIT = 4

const textLink = 'inline-flex min-h-11 cursor-pointer items-center rounded-lg px-2 font-semibold underline underline-offset-4 hover:text-tag-ink'

const steps: { title: string; text: string; icon: ReactNode }[] = [
  {
    title: 'Donor posts surplus',
    text: 'Plates, dishes and when it was cooked.',
    icon: <path d="M3 17h18M5 17a7 7 0 0 1 14 0M12 10V7M10 7h4M4 20h16" />,
  },
  {
    title: 'Smart split',
    text: 'Shared across nearby NGOs that can take it before the deadline.',
    icon: <path d="M4 12h5M9 12l7-6h4M9 12l7 6h4M17 3l3 3-3 3M17 15l3 3-3 3" />,
  },
  {
    title: 'NGOs accept or reject',
    text: 'Only rejected shares are re-offered.',
    icon: <path d="m3 12 4 4 7-8M16 10l5 5M21 10l-5 5" />,
  },
  {
    title: 'Pickup and delivery',
    text: 'A volunteer picks up, and the NGO confirms delivery.',
    icon: (
      <>
        <path d="M5 17H3V6h11v11H9M14 10h4l3 3v4h-2M14 17h1" />
        <circle cx="7" cy="17" r="2" />
        <circle cx="17" cy="17" r="2" />
      </>
    ),
  },
]

function HowItWorks() {
  return (
    <section aria-labelledby="how-it-works">
      <div className="mb-8 text-center">
        <Eyebrow>How it works</Eyebrow>
        <h2 id="how-it-works" className="text-3xl font-extrabold text-balance md:text-4xl">
          From leftover to delivered in four steps
        </h2>
      </div>
      <ol className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        {steps.map((step, index) => (
          <li key={step.title}>
            <Card className="h-full transition-[translate,box-shadow] duration-200 hover:shadow-[0_8px_28px_rgb(38_38_38/0.1)] motion-safe:hover:-translate-y-0.5 lg:p-6">
              <div className="flex items-center justify-between">
                <span className="flex size-12 items-center justify-center rounded-full bg-tag text-tag-ink">
                  <svg
                    viewBox="0 0 24 24"
                    className="size-6"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.75"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    {step.icon}
                  </svg>
                </span>
                <span className="text-sm font-semibold text-muted">Step {index + 1}</span>
              </div>
              <h3 className="mt-4 text-xl font-bold">{step.title}</h3>
              <p className="mt-1 text-muted">{step.text}</p>
            </Card>
          </li>
        ))}
      </ol>
    </section>
  )
}

function RecentRescues({ stats }: { stats: Stats }) {
  const now = Date.parse(stats.serverTime)
  return (
    <section aria-labelledby="recent-rescues">
      <div className="mb-8 text-center">
        <h2 id="recent-rescues" className="text-3xl font-extrabold md:text-4xl">
          Recent rescues
        </h2>
        {stats.syntheticData && <Badge className="mt-3">Synthetic demo data</Badge>}
      </div>
      <ul className="grid gap-4 md:grid-cols-2">
        {stats.recentDeliveries.slice(0, RECENT_LIMIT).map((item) => (
          <li key={item.allocationId}>
            <Card className="h-full">
              <div className="flex items-baseline justify-between gap-3">
                <Plates count={item.deliveredPlates} />
                <time dateTime={item.deliveredAt} title={formatDateTime(item.deliveredAt)} className="shrink-0 text-sm text-muted">
                  {formatAgo(item.deliveredAt, now)}
                </time>
              </div>
              <p className="mt-1 break-words">
                {item.donorName} <span aria-hidden="true">→</span>
                <span className="sr-only">to</span> <strong className="font-semibold">{item.ngoName}</strong>
              </p>
            </Card>
          </li>
        ))}
      </ul>
    </section>
  )
}

/** First page of the site: open demo mode, sign in, register, or open the admin view. */
export function EntryPage() {
  const { enterDemo, enterAdmin, entryMode, persona } = useApp()
  const demoHome = homeByRole[persona.role === 'admin' ? 'donor' : persona.role]
  const navigate = useNavigate()
  const [destination, setDestination] = useState<string | null>(null)
  const [stats, setStats] = useState<Stats | null>(null)

  // Move on only after the chosen mode is saved, so the route guard sees it.
  useEffect(() => {
    if (destination && entryMode) void navigate(destination)
  }, [destination, entryMode, navigate])

  // One request feeds both the totals and the recent rescues.
  const loadStats = useCallback(async () => {
    const response = await getStats()
    setStats(response)
    return response
  }, [])

  return (
    <main className="mx-auto grid max-w-5xl grid-cols-1 gap-20 px-4 pt-12 pb-12 md:gap-28 md:pt-20">
      <div className="text-center">
        <Eyebrow>Surplus food redistribution</Eyebrow>
        <h1 aria-label="FeastForward" className="text-5xl leading-tight font-extrabold md:text-8xl">
          <Wordmark />
        </h1>
        <p className="mx-auto mt-4 max-w-xl text-lg text-balance text-muted md:text-xl">
          Wedding-season surplus, matched to nearby NGOs before the deadline, and tracked until it's delivered.
        </p>
        <button
          type="button"
          className={buttonClass('primary', 'mt-8 min-h-13 px-8')}
          onClick={() => {
            setDestination(demoHome)
            enterDemo()
          }}
        >
          Try the live demo
          <Arrow />
        </button>
        <p className="mt-3 flex items-center justify-center gap-1">
          <Link to="/signin" className={textLink}>
            Sign in
          </Link>
          <span aria-hidden="true" className="text-muted">
            ·
          </span>
          <Link to="/register" className={textLink}>
            Register
          </Link>
        </p>
        {!USE_MOCKS && (
          <p className="mt-5 inline-flex items-center gap-2 rounded-full border border-line bg-card px-4 py-1.5 text-sm font-medium">
            <span aria-hidden="true" className="relative flex size-2">
              <span className="absolute inset-0 rounded-full bg-green motion-safe:animate-ping" />
              <span className="relative size-2 rounded-full bg-green-strong" />
            </span>
            Live on AWS
          </p>
        )}
      </div>

      <Reveal>
        <ImpactNumbers load={loadStats} />
      </Reveal>

      <Reveal>
        <HowItWorks />
      </Reveal>

      {stats && stats.recentDeliveries.length > 0 && (
        <Reveal>
          <RecentRescues stats={stats} />
        </Reveal>
      )}

      <p className="text-center text-sm text-muted">
        FeastForward staff?{' '}
        <button
          type="button"
          className={textLink}
          onClick={() => {
            setDestination('/admin')
            enterAdmin()
          }}
        >
          View as admin
        </button>
      </p>
    </main>
  )
}
