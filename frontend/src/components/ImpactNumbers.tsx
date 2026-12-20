import type { Stats } from '../api'
import { useApp } from '../app/AppContext'
import { useCountUp } from '../lib/useCountUp'
import { ApiView } from './ApiView'
import { Bar, Loading } from './Skeleton'
import { Badge } from './ui/badge'
import { Card } from './ui/card'

function tiles(stats: Stats): { label: string; value: number; unit?: string; estimate?: boolean }[] {
  return [
    { label: 'People fed', value: stats.peopleFed },
    { label: 'Food mass', estimate: true, value: stats.foodMassKg, unit: 'kg' },
    { label: 'CO₂e', estimate: true, value: stats.co2eKg, unit: 'kg' },
    { label: 'Average match time', value: stats.avgMatchMinutes, unit: 'min' },
  ]
}

/** A number on its way up from 0. Screen readers get only the final value. */
function CountedNumber({ value, unit, progress }: { value: number; unit?: string; progress: number }) {
  const decimals = Math.min(2, String(value).split('.')[1]?.length ?? 0)
  const text = (amount: number) =>
    amount.toLocaleString('en-IN', { minimumFractionDigits: decimals, maximumFractionDigits: decimals }) +
    (unit ? ` ${unit}` : '')
  return (
    <>
      <span aria-hidden="true">{text(value * progress)}</span>
      <span className="sr-only">{text(value)}</span>
    </>
  )
}

function Totals({ stats }: { stats: Stats }) {
  const progress = useCountUp()
  return (
    <>
      {stats.syntheticData && (
        <p className="mb-5 text-center">
          <Badge>Synthetic demo data</Badge>
        </p>
      )}
      <dl className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="col-span-full mb-4 flex flex-col-reverse text-center">
          <dt className="mt-2 text-lg font-semibold">Plates rescued</dt>
          <dd className="font-heading text-7xl leading-none font-extrabold tracking-[-0.02em] text-green-strong md:text-8xl">
            <CountedNumber value={stats.platesRescued} progress={progress} />
          </dd>
        </div>
        {tiles(stats).map((tile) => (
          <Card key={tile.label} className="flex flex-col-reverse justify-end max-sm:px-4">
            {/* Same row height with and without the pill, so the labels line up across the cards. */}
            <dt className="mt-2 flex min-h-6 flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted">
              {tile.label}
              {tile.estimate && (
                <span className="rounded-full bg-line px-2 py-0.5 text-xs font-medium text-ink">estimate</span>
              )}
            </dt>
            <dd className="font-heading text-2xl leading-tight font-bold md:text-3xl md:leading-tight">
              <CountedNumber value={tile.value} unit={tile.unit} progress={progress} />
            </dd>
          </Card>
        ))}
      </dl>
    </>
  )
}

/** Impact totals from GET /stats. They refresh on the same interval as the rest of the app. */
export function ImpactNumbers({ load }: { load: () => Promise<Stats> }) {
  const { config } = useApp()
  return (
    <section aria-labelledby="impact-numbers">
      <div className="mb-5 text-center">
        <h2 id="impact-numbers" className="text-2xl font-bold md:text-3xl">
          Together, we're rescuing festive food
        </h2>
        <p className="mt-1 text-muted">What delivered donations add up to.</p>
      </div>
      <ApiView
        load={load}
        pollSeconds={config.pollSeconds}
        skeleton={
          <Loading>
            <Bar className="mx-auto h-16 w-48" />
            <div className="mt-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
              {[0, 1, 2, 3].map((item) => (
                <Card key={item} className="grid gap-2">
                  <Bar className="h-7 w-1/2" />
                  <Bar />
                </Card>
              ))}
            </div>
          </Loading>
        }
      >
        {(stats) => <Totals stats={stats} />}
      </ApiView>
    </section>
  )
}
