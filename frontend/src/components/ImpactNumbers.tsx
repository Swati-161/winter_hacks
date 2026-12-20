import { getStats, type Stats } from '../api'
import { useApp } from '../app/AppContext'
import { ApiView } from './ApiView'
import { Bar, Loading } from './Skeleton'
import { Badge } from './ui/badge'
import { Card } from './ui/card'

function tiles(stats: Stats): { label: string; value: string; estimate?: boolean }[] {
  return [
    { label: 'People fed', value: stats.peopleFed.toLocaleString('en-IN') },
    { label: 'Food mass', estimate: true, value: `${stats.foodMassKg.toLocaleString('en-IN')} kg` },
    { label: 'CO₂e', estimate: true, value: `${stats.co2eKg.toLocaleString('en-IN')} kg` },
    { label: 'Average match time', value: `${stats.avgMatchMinutes.toLocaleString('en-IN')} min` },
  ]
}

/** Impact totals from GET /stats. They refresh on the same interval as the rest of the app. */
export function ImpactNumbers() {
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
        load={getStats}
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
        {(stats) => (
          <>
            {stats.syntheticData && (
              <p className="mb-5 text-center">
                <Badge>Synthetic demo data</Badge>
              </p>
            )}
            <dl className="grid grid-cols-2 gap-4 lg:grid-cols-4">
              <div className="col-span-full mb-4 flex flex-col-reverse text-center">
                <dt className="mt-2 text-lg font-semibold">Plates rescued</dt>
                <dd className="font-heading text-6xl leading-none font-extrabold tracking-[-0.02em] text-green-strong md:text-7xl">
                  {stats.platesRescued.toLocaleString('en-IN')}
                </dd>
              </div>
              {tiles(stats).map((tile) => (
                <Card key={tile.label} className="flex flex-col-reverse justify-end">
                  <dt className="flex flex-wrap items-center gap-x-2 text-sm text-muted">
                    {tile.label}
                    {tile.estimate && <Badge>estimate</Badge>}
                  </dt>
                  <dd className="font-heading text-2xl font-bold md:text-3xl">{tile.value}</dd>
                </Card>
              ))}
            </dl>
          </>
        )}
      </ApiView>
    </section>
  )
}
