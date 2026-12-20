import { useCallback } from 'react'
import { getRoute, type Route } from '../api'
import { useApp } from '../app/AppContext'
import { humanize, formatDateTime } from '../lib/format'
import { volunteerName } from '../lib/volunteers'
import { ApiView } from './ApiView'
import { StreetMap, type StreetMarker } from './StreetMap'

function TrackingView({ route, title, plates }: { route: Route; title: string; plates: number }) {
  const { personas } = useApp()
  const line = route.geometry.coordinates.map(([lng, lat]) => ({ lat, lng }))
  const pickup = route.stops.find((stop) => stop.kind === 'pickup')
  const dropoff = route.stops.find((stop) => stop.kind === 'dropoff')
  const volunteer = route.volunteerLocation
  const name = route.volunteerName || (route.volunteerId ? volunteerName(personas, route.volunteerId) : 'Volunteer')
  const status = route.allocationStatus ? humanize(route.allocationStatus) : 'Accepted'
  const markers: StreetMarker[] = []
  if (pickup) markers.push({ point: pickup, label: 'Pickup', kind: 'pickup' })
  if (dropoff) markers.push({ point: dropoff, label: 'Dropoff', kind: 'dropoff' })
  if (volunteer) markers.push({ point: volunteer, label: name, kind: 'volunteer' })

  // The saved route runs from pickup to dropoff. Before pickup, show the volunteer's approach as well.
  const nextStop = route.allocationStatus === 'picked_up' ? dropoff : pickup
  const path = volunteer && nextStop ? [volunteer, nextStop, ...line] : line

  return (
    <div className="grid gap-3 rounded-2xl border border-line bg-card p-3">
      <div>
        <h3 className="text-lg font-bold">
          {title} ({plates} plates)
        </h3>
        <p className="text-sm">
          <span className="mr-2 inline-block size-2 rounded-full bg-green-strong align-middle" aria-hidden="true" />
          {status === 'In Transit' || route.allocationStatus === 'picked_up' ? 'In transit' : status}
          {' · Volunteer '}
          {name}
        </p>
      </div>
      <StreetMap
        label={`Map of volunteer ${name} travelling from pickup to dropoff`}
        points={path}
        line={path}
        markers={markers}
        badge={`ETA: ${route.etaMinutes} ${route.etaMinutes === 1 ? 'min' : 'mins'} away`}
      />
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted">
        <li><span className="mr-1 inline-block size-2.5 rounded-full bg-ink" /> Pickup</li>
        <li><span className="mr-1 inline-block size-2.5 rounded-full bg-green-strong" /> Dropoff</li>
        {volunteer && <li><span className="mr-1 inline-block size-2.5 rounded-full bg-blue-600" /> Volunteer</li>}
      </ul>
      {volunteer ? (
        <p className="text-sm text-muted">
          {volunteer.updatedAt
            ? `Volunteer location updated ${formatDateTime(volunteer.updatedAt)}.`
            : 'Showing the volunteer’s saved location. It updates while the volunteer has their pickup page open and location access is allowed.'}
        </p>
      ) : (
        <p className="text-sm text-muted">The volunteer’s location is not available yet.</p>
      )}
    </div>
  )
}

/** Map that follows the assigned volunteer for an accepted or picked-up allocation. */
export function VolunteerTracking({
  allocationId,
  title,
  plates,
}: {
  allocationId: string
  title: string
  plates: number
}) {
  const { config } = useApp()
  const load = useCallback(() => getRoute(allocationId), [allocationId])
  return (
    <ApiView
      load={load}
      pollSeconds={config.pollSeconds}
      skeleton={<div className="h-64 rounded-2xl bg-line motion-safe:animate-pulse" />}
    >
      {(route) => <TrackingView route={route} title={title} plates={plates} />}
    </ApiView>
  )
}
