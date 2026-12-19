import { getStats, type Stats } from '../api'
import { ApiView } from '../components/ApiView'
import { CardList, Page } from '../components/Page'
import { Badge } from '../components/ui/badge'
import { Card } from '../components/ui/card'
import { formatDateTime } from '../lib/format'

function tiles(stats: Stats) {
  return [
    { label: 'Plates rescued', value: stats.platesRescued.toLocaleString('en-IN') },
    { label: 'People fed', value: stats.peopleFed.toLocaleString('en-IN') },
    { label: 'Food mass (estimate)', value: `${stats.foodMassKg.toLocaleString('en-IN')} kg` },
    { label: 'CO₂e (estimate)', value: `${stats.co2eKg.toLocaleString('en-IN')} kg` },
  ]
}

export function ImpactPage() {
  return (
    <Page title="Impact" intro="What delivered donations add up to.">
      <ApiView load={getStats}>
        {(stats) => (
          <>
            {stats.syntheticData && (
              <Badge tone="marigold" className="mb-3">
                Includes synthetic demo data
              </Badge>
            )}
            <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">
              {tiles(stats).map((tile) => (
                <Card key={tile.label} className="flex flex-col-reverse justify-end">
                  <dt className="text-sm text-muted">{tile.label}</dt>
                  <dd className="text-2xl font-bold text-leaf">{tile.value}</dd>
                </Card>
              ))}
            </dl>
            <h2 className="mt-6 mb-3 text-lg font-bold text-maroon">Recent deliveries</h2>
            <CardList items={stats.recentDeliveries} itemKey={(item) => item.allocationId} empty="No deliveries yet.">
              {(item) => (
                <>
                  <h3 className="font-semibold">
                    {item.donorName} to {item.ngoName}
                  </h3>
                  <p className="mt-1">
                    {item.deliveredPlates} plates, {item.peopleFed} people fed
                  </p>
                  <p className="text-sm text-muted">{formatDateTime(item.deliveredAt)}</p>
                </>
              )}
            </CardList>
          </>
        )}
      </ApiView>
    </Page>
  )
}
