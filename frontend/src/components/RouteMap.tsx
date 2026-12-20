import { useCallback } from 'react'
import { getRoute, type Route } from '../api'
import { useApp } from '../app/AppContext'
import { directionsUrl } from '../lib/maps'
import { ApiView } from './ApiView'
import { buttonClass } from './ui/buttonClass'

const WIDTH = 600
const HEIGHT = 320
const PAD = 28

interface Point {
  lat: number
  lng: number
}

/** Draws points on a flat picture. Longitude is squeezed by latitude so distances keep their shape. */
function projector(points: Point[]) {
  const latScale = Math.cos(((points[0]?.lat ?? 0) * Math.PI) / 180)
  const xs = points.map((point) => point.lng * latScale)
  const ys = points.map((point) => point.lat)
  const minX = Math.min(...xs)
  const maxX = Math.max(...xs)
  const minY = Math.min(...ys)
  const maxY = Math.max(...ys)
  const spanX = Math.max(maxX - minX, 0.002)
  const spanY = Math.max(maxY - minY, 0.002)
  const scale = Math.min((WIDTH - 2 * PAD) / spanX, (HEIGHT - 2 * PAD) / spanY)
  const offsetX = (WIDTH - spanX * scale) / 2
  const offsetY = (HEIGHT - spanY * scale) / 2
  return (point: Point) => ({
    x: offsetX + (point.lng * latScale - minX) * scale + ((spanX - (maxX - minX)) * scale) / 2,
    y: HEIGHT - (offsetY + (point.lat - minY) * scale + ((spanY - (maxY - minY)) * scale) / 2),
  })
}

export function MapCanvas({
  lines = [],
  markers,
  label,
}: {
  lines?: { points: Point[]; dashed?: boolean }[]
  markers: { point: Point; label: string; color: string }[]
  label: string
}) {
  const all = [...lines.flatMap((line) => line.points), ...markers.map((marker) => marker.point)]
  if (all.length === 0) return null
  const project = projector(all)
  return (
    <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} role="img" aria-label={label} className="h-auto w-full rounded-2xl border border-line bg-[#f4efe4]">
      {lines.map((line, index) => (
        <polyline
          key={index}
          points={line.points
            .map((point) => {
              const { x, y } = project(point)
              return `${x.toFixed(1)},${y.toFixed(1)}`
            })
            .join(' ')}
          fill="none"
          stroke="#2f8a4e"
          strokeWidth={5}
          strokeLinejoin="round"
          strokeLinecap="round"
          strokeDasharray={line.dashed ? '10 8' : undefined}
        />
      ))}
      {markers.map((marker, index) => {
        const { x, y } = project(marker.point)
        return (
          <g key={index}>
            <circle cx={x} cy={y} r={9} fill={marker.color} stroke="white" strokeWidth={2}>
              <title>{marker.label}</title>
            </circle>
            <text x={x + 12} y={y - 10} fontSize={14} fill="#3a1a14" fontWeight={600}>
              {marker.label}
            </text>
          </g>
        )
      })}
    </svg>
  )
}

function RouteView({ route }: { route: Route }) {
  const points = route.geometry.coordinates.map(([lng, lat]) => ({ lat, lng }))
  const road = route.source === 'location_service'
  const pickup = route.stops.find((stop) => stop.kind === 'pickup') ?? points[0]
  const dropoff = route.stops.find((stop) => stop.kind === 'dropoff') ?? points[points.length - 1]
  if (!pickup || !dropoff) return null
  return (
    <div className="grid gap-2">
      <MapCanvas
        label={road ? 'Road route from pickup to dropoff' : 'Straight line from pickup to dropoff'}
        lines={[{ points, dashed: !road }]}
        markers={[
          { point: pickup, label: 'Pickup', color: '#f7a823' },
          { point: dropoff, label: 'Dropoff', color: '#2c6136' },
        ]}
      />
      <p className="text-sm text-muted">
        About {route.etaMinutes} min travel.{' '}
        {road ? 'Road route from Amazon Location Service.' : 'Straight line, because the road route was unavailable.'}
      </p>
      <a href={directionsUrl(dropoff, pickup)} target="_blank" rel="noreferrer" className={buttonClass('outline', 'justify-self-start')}>
        Open directions in Google Maps
      </a>
    </div>
  )
}

/** The route from the pickup to the NGO, loaded from GET /routes/{id}. */
export function RouteMap({ routeId, pickup, dropoff }: { routeId: string; pickup?: Point; dropoff?: Point }) {
  const { config } = useApp()
  const load = useCallback(() => getRoute(routeId), [routeId])
  if (!config.mapsEnabled) {
    if (!dropoff) return null
    return (
      <a href={directionsUrl(dropoff, pickup)} target="_blank" rel="noreferrer" className={buttonClass('outline', 'justify-self-start')}>
        Open directions in Google Maps
      </a>
    )
  }
  return (
    <ApiView load={load} skeleton={<div className="h-40 rounded-2xl bg-line motion-safe:animate-pulse" />}>
      {(route) => <RouteView route={route} />}
    </ApiView>
  )
}
