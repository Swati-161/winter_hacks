import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { getCommandCentre } from '../api'
import { useApp } from '../app/AppContext'
import { ApiView } from '../components/ApiView'
import { Page } from '../components/Page'
import { MapCanvas, MarkerKey } from '../components/RouteMap'
import { ListSkeleton } from '../components/Skeleton'
import { StatusBadge } from '../components/StatusBadge'
import { Badge } from '../components/ui/badge'
import { buttonClass } from '../components/ui/buttonClass'
import { Card } from '../components/ui/card'
import { isClosed } from '../lib/donationStatus'
import { formatDateTime } from '../lib/format'
import { volunteerName } from '../lib/volunteers'

const detailPath = (donationId: string) => `/donor/donations/${encodeURIComponent(donationId)}`

function ListCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card>
      <h2 className="mb-3 text-xl font-bold">{title}</h2>
      <ul className="divide-y divide-line text-sm">{children}</ul>
    </Card>
  )
}

const rowClass = 'flex min-h-11 items-center justify-between gap-3 py-1'

export function CommandCentrePage() {
  const { config, personas } = useApp()
  const ngoName = (ngoId: string) =>
    personas.find((item) => item.ngoId === ngoId)?.displayName ?? ngoId
  const ngoLabel = (item: { ngoId: string; ngoName?: string }) => item.ngoName || ngoName(item.ngoId)
  const volunteerLabel = (item: { volunteerId: string; volunteerName?: string }) =>
    item.volunteerName || volunteerName(personas, item.volunteerId)

  return (
    <Page eyebrow="Admin" title="Rescue Command Centre" intro="Donations, NGOs, volunteers and deadline alerts across the city. Locations are synthetic demo data.">
      <Link to="/admin/registrations" className={buttonClass('outline', 'mb-6 w-full sm:w-auto')}>
        Review registration requests
      </Link>
      <ApiView load={getCommandCentre} skeleton={<ListSkeleton />} pollSeconds={config.pollSeconds}>
        {(data) => {
          const open = data.donations.filter((item) => !isClosed(item.status) && item.status !== 'needs_review')
          const others = data.donations.filter((item) => !open.includes(item))
          const ngoNames = new Map(data.ngos.map((item) => [item.ngoId, ngoLabel(item)]))
          const volunteerNames = new Map(data.volunteers.map((item) => [item.volunteerId, volunteerLabel(item)]))
          return (
            <div className="grid grid-cols-1 gap-4">
              <Card className="grid gap-3">
                <MapCanvas
                  label="Map of donations, NGOs and volunteers"
                  markers={[
                    ...open.map((item) => ({ point: item, label: `${item.plates} plates`, kind: 'open' as const })),
                    ...data.ngos.map((item) => ({ point: item, label: ngoLabel(item), kind: 'ngo' as const })),
                    ...data.volunteers.map((item) => ({
                      point: item,
                      label: volunteerLabel(item),
                      kind: 'volunteer' as const,
                      quiet: true,
                    })),
                    ...others.map((item) => ({
                      point: item,
                      label: `${item.plates} plates`,
                      kind: 'finished' as const,
                      quiet: true,
                    })),
                  ]}
                />
                <ul className="flex flex-wrap gap-x-4 gap-y-2 text-sm">
                  <MarkerKey kind="open">Open donation</MarkerKey>
                  <MarkerKey kind="finished">Finished or in review</MarkerKey>
                  <MarkerKey kind="ngo">NGO</MarkerKey>
                  <MarkerKey kind="volunteer">Volunteer</MarkerKey>
                </ul>
                <p className="text-sm text-muted">Updated {formatDateTime(data.serverTime)}</p>
              </Card>

              <section className="my-6">
                <h2 className="mb-4 text-2xl font-bold">Deadline alerts ({data.alerts.length})</h2>
                {data.alerts.length === 0 ? (
                  <Card className="border-dashed text-center text-muted">No deadline alerts.</Card>
                ) : (
                  <ul className="grid gap-4 md:grid-cols-2">
                    {data.alerts.map((alert) => (
                      <li key={`${alert.kind}-${alert.donationId}`}>
                        <Card className="h-full">
                          <p>{alert.message}</p>
                          <Link
                            to={detailPath(alert.donationId)}
                            aria-label={`View donation ${alert.donationId}`}
                            className="inline-flex min-h-11 items-center font-semibold underline"
                          >
                            View donation
                          </Link>
                        </Card>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-3">
                <ListCard title={`Open donations (${open.length})`}>
                  {open.map((item) => (
                    <li key={item.donationId} className={rowClass}>
                      <Link to={detailPath(item.donationId)} className="inline-flex min-h-11 items-center font-semibold underline">
                        {item.plates} plates
                      </Link>
                      <StatusBadge status={item.status} />
                    </li>
                  ))}
                  {open.length === 0 && <li className="text-muted">No open donations.</li>}
                </ListCard>
                <ListCard title={`NGOs (${data.ngos.length})`}>
                  {data.ngos.map((item) => (
                    <li key={item.ngoId} className={rowClass}>
                      <span className="min-w-0 break-words">{ngoLabel(item)}</span>
                      <span className="shrink-0 text-muted">{item.availableCapacityPlates} plates free</span>
                    </li>
                  ))}
                </ListCard>
                <ListCard title={`Volunteers (${data.volunteers.length})`}>
                  {data.volunteers.map((item) => (
                    <li key={item.volunteerId} className={rowClass}>
                      <span className="min-w-0 break-words">{volunteerLabel(item)}</span>
                      <Badge tone={item.available ? 'green' : 'neutral'}>{item.available ? 'Available' : 'Not available'}</Badge>
                    </li>
                  ))}
                </ListCard>
              </div>

              <Card>
                <h2 className="mb-3 text-xl font-bold">Allocations ({data.allocations.length})</h2>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr className="text-muted">
                        <th className="py-2 pr-4 font-medium">NGO</th>
                        <th className="py-2 pr-4 font-medium">Plates</th>
                        <th className="py-2 pr-4 font-medium">Volunteer</th>
                        <th className="py-2 font-medium">Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.allocations.map((item) => (
                        <tr key={item.allocationId} className="border-t border-line">
                          <td className="py-2 pr-4">{ngoNames.get(item.ngoId) ?? ngoName(item.ngoId)}</td>
                          <td className="py-2 pr-4 tabular-nums">{item.allocatedPlates}</td>
                          <td className="py-2 pr-4">
                            {item.volunteerId
                              ? volunteerNames.get(item.volunteerId) ?? volunteerName(personas, item.volunteerId)
                              : 'None'}
                          </td>
                          <td className="py-2 whitespace-nowrap"><StatusBadge status={item.status} /></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Card>
            </div>
          )
        }}
      </ApiView>
    </Page>
  )
}
