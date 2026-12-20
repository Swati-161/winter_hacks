import { Link } from 'react-router-dom'
import { getCommandCentre } from '../api'
import { useApp } from '../app/AppContext'
import { ApiView } from '../components/ApiView'
import { Page } from '../components/Page'
import { MapCanvas } from '../components/RouteMap'
import { ListSkeleton } from '../components/Skeleton'
import { StatusBadge } from '../components/StatusBadge'
import { Card } from '../components/ui/card'
import { formatDateTime } from '../lib/format'

export function CommandCentrePage() {
  const { config } = useApp()
  return (
    <Page eyebrow="Admin" title="Rescue Command Centre" intro="Donations, NGOs, volunteers and deadline alerts across the city. Locations are synthetic demo data.">
      <ApiView load={getCommandCentre} skeleton={<ListSkeleton />} pollSeconds={config.pollSeconds}>
        {(data) => {
          const open = data.donations.filter((item) => !['delivered', 'expired', 'needs_review'].includes(item.status))
          return (
            <div className="grid gap-5">
              <Card className="grid gap-3">
                <MapCanvas
                  label="Map of donations, NGOs and volunteers"
                  markers={[
                    ...data.donations.map((item) => ({
                      point: item,
                      label: `${item.plates} plates`,
                      color: ['delivered', 'expired'].includes(item.status) ? '#9b8a80' : '#7a1f2b',
                    })),
                    ...data.ngos.map((item) => ({ point: item, label: item.ngoId, color: '#2c6136' })),
                    ...data.volunteers.map((item) => ({ point: item, label: item.volunteerId, color: '#1f4e79' })),
                  ]}
                />
                <ul className="flex flex-wrap gap-4 text-sm">
                  <li><span className="mr-1 inline-block size-3 rounded-full bg-green-strong" />Open donation</li>
                  <li><span className="mr-1 inline-block size-3 rounded-full bg-[#9b8a80]" />Finished donation</li>
                  <li><span className="mr-1 inline-block size-3 rounded-full bg-green-strong" />NGO</li>
                  <li><span className="mr-1 inline-block size-3 rounded-full bg-[#1f4e79]" />Volunteer</li>
                </ul>
                <p className="text-sm text-muted">Updated {formatDateTime(data.serverTime)}</p>
              </Card>

              <section>
                <h2 className="mb-3 text-lg font-bold text-green-strong">Deadline alerts ({data.alerts.length})</h2>
                {data.alerts.length === 0 ? (
                  <Card className="border-dashed text-center text-muted">No deadline alerts.</Card>
                ) : (
                  <ul className="grid gap-2">
                    {data.alerts.map((alert) => (
                      <li key={`${alert.kind}-${alert.donationId}`}>
                        <Card className="bg-surface-alt">
                          <Link to={`/donor/donations/${encodeURIComponent(alert.donationId)}`} className="font-semibold underline">
                            {alert.donationId}
                          </Link>
                          : {alert.message}
                        </Card>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              <div className="grid gap-5 md:grid-cols-3">
                <Card>
                  <h2 className="mb-2 font-bold text-green-strong">Open donations ({open.length})</h2>
                  <ul className="grid gap-2 text-sm">
                    {open.map((item) => (
                      <li key={item.donationId} className="flex items-center justify-between gap-2">
                        <span>{item.plates} plates</span>
                        <StatusBadge status={item.status} />
                      </li>
                    ))}
                    {open.length === 0 && <li className="text-muted">No open donations.</li>}
                  </ul>
                </Card>
                <Card>
                  <h2 className="mb-2 font-bold text-green-strong">NGOs ({data.ngos.length})</h2>
                  <ul className="grid gap-2 text-sm">
                    {data.ngos.map((item) => (
                      <li key={item.ngoId} className="flex justify-between gap-2">
                        <span>{item.ngoId}</span>
                        <span>{item.availableCapacityPlates} plates available</span>
                      </li>
                    ))}
                  </ul>
                </Card>
                <Card>
                  <h2 className="mb-2 font-bold text-green-strong">Volunteers ({data.volunteers.length})</h2>
                  <ul className="grid gap-2 text-sm">
                    {data.volunteers.map((item) => (
                      <li key={item.volunteerId} className="flex justify-between gap-2">
                        <span>{item.volunteerId}</span>
                        <span>{item.available ? 'Available' : 'Not available'}</span>
                      </li>
                    ))}
                  </ul>
                </Card>
              </div>

              <Card>
                <h2 className="mb-2 font-bold text-green-strong">Allocations ({data.allocations.length})</h2>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr className="text-muted">
                        <th className="py-1 pr-3 font-medium">NGO</th>
                        <th className="py-1 pr-3 font-medium">Plates</th>
                        <th className="py-1 pr-3 font-medium">Volunteer</th>
                        <th className="py-1 font-medium">Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.allocations.map((item) => (
                        <tr key={item.allocationId} className="border-t border-line">
                          <td className="py-1 pr-3">{item.ngoId}</td>
                          <td className="py-1 pr-3">{item.allocatedPlates}</td>
                          <td className="py-1 pr-3">{item.volunteerId ?? 'None'}</td>
                          <td className="py-1"><StatusBadge status={item.status} /></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Card>

              <Link to="/admin/registrations" className="font-semibold text-green-strong underline">
                Review registration requests
              </Link>
            </div>
          )
        }}
      </ApiView>
    </Page>
  )
}
