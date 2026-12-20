import { useCallback } from 'react'
import { getRoute, type Route } from '../api'
import { useApp } from '../app/AppContext'
import { cn } from '../lib/cn'
import { directionsUrl } from '../lib/maps'
import { ApiView } from './ApiView'
import { Arrow } from './ui/arrow'
import { buttonClass } from './ui/buttonClass'

const WIDTH = 600
const HEIGHT = 320
const PAD = 28

interface Point {
  lat: number
  lng: number
}

interface Point2 {
  x: number
  y: number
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

export type MarkerKind = 'pickup' | 'dropoff' | 'open' | 'finished' | 'ngo' | 'volunteer'

/** Shape as well as colour, so the kinds can be told apart without colour. */
const markerStyles: Record<MarkerKind, { shape: 'circle' | 'square' | 'diamond'; className: string }> = {
  pickup: { shape: 'circle', className: 'fill-ink' },
  dropoff: { shape: 'square', className: 'fill-green-strong' },
  open: { shape: 'circle', className: 'fill-green-strong' },
  finished: { shape: 'circle', className: 'fill-control' },
  ngo: { shape: 'square', className: 'fill-ink' },
  volunteer: { shape: 'diamond', className: 'fill-green' },
}

function Marker({ kind, x, y, title }: { kind: MarkerKind; x: number; y: number; title?: string }) {
  const { shape, className } = markerStyles[kind]
  const style = cn(className, 'stroke-card')
  return shape === 'circle' ? (
    <circle cx={x} cy={y} r={9} className={style} strokeWidth={2}>
      {title && <title>{title}</title>}
    </circle>
  ) : (
    <rect
      x={x - 8}
      y={y - 8}
      width={16}
      height={16}
      rx={3}
      transform={shape === 'diamond' ? `rotate(45 ${x} ${y})` : undefined}
      className={style}
      strokeWidth={2}
    >
      {title && <title>{title}</title>}
    </rect>
  )
}

/** One entry of a map legend. */
export const MarkerKey = ({ kind, children }: { kind: MarkerKind; children: string }) => (
  <li className="inline-flex items-center gap-2">
    <svg viewBox="0 0 26 26" className="size-5 shrink-0" aria-hidden="true">
      <Marker kind={kind} x={13} y={13} />
    </svg>
    {children}
  </li>
)

interface MapMarker {
  point: Point
  label: string
  kind: MarkerKind
  /** Only show the label on hover. */
  quiet?: boolean
}

/** Puts each label right or left of its marker, wherever it covers nothing. With no room, it shows on hover only. */
function placeLabels(markers: MapMarker[], project: (point: Point) => Point2) {
  const spots = markers.map((marker) => project(marker.point))
  const taken: { left: number; right: number; y: number }[] = []
  return markers.map((marker, index) => {
    const { x, y } = spots[index]
    const width = marker.label.length * 7.5
    const fits = (left: number) => {
      const right = left + width
      return (
        left >= 0 &&
        right <= WIDTH &&
        !taken.some((item) => Math.abs(item.y - y) < 18 && item.left < right && left < item.right) &&
        !spots.some((spot) => Math.abs(spot.y - y) < 14 && spot.x + 9 > left && spot.x - 9 < right)
      )
    }
    const left = marker.quiet ? undefined : [x + 14, x - 14 - width].find(fits)
    if (left !== undefined) taken.push({ left, right: left + width, y })
    return { ...marker, x, y, flip: left !== undefined && left < x, hidden: left === undefined }
  })
}

export function MapCanvas({
  lines = [],
  markers,
  label,
}: {
  lines?: { points: Point[]; dashed?: boolean }[]
  /** Most important first: those are drawn on top and get their label first. */
  markers: MapMarker[]
  label: string
}) {
  const all = [...lines.flatMap((line) => line.points), ...markers.map((marker) => marker.point)]
  if (all.length === 0) return null
  const project = projector(all)
  const placed = placeLabels(markers, project)
  return (
    <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} role="img" aria-label={label} className="h-auto w-full rounded-2xl border border-line bg-surface-alt">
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
          className="stroke-green-strong"
          strokeWidth={5}
          strokeLinejoin="round"
          strokeLinecap="round"
          strokeDasharray={line.dashed ? '10 8' : undefined}
        />
      ))}
      {[...placed].reverse().map((marker, index) => (
        <Marker key={index} kind={marker.kind} x={marker.x} y={marker.y} title={marker.label} />
      ))}
      {placed.map(
        (marker, index) =>
          !marker.hidden && (
            <text
              key={index}
              x={marker.flip ? marker.x - 14 : marker.x + 14}
              y={marker.y + 5}
              textAnchor={marker.flip ? 'end' : 'start'}
              fontSize={14}
              fontWeight={600}
              strokeWidth={4}
              strokeLinejoin="round"
              paintOrder="stroke"
              className="pointer-events-none fill-ink stroke-surface-alt"
            >
              {marker.label}
            </text>
          ),
      )}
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
          { point: pickup, label: 'Pickup', kind: 'pickup' },
          { point: dropoff, label: 'Dropoff', kind: 'dropoff' },
        ]}
      />
      <p className="text-sm text-muted">
        About {route.etaMinutes} min travel.{' '}
        {road ? 'Road route from Amazon Location Service.' : 'Straight line, because the road route was unavailable.'}
      </p>
      <a href={directionsUrl(dropoff, pickup)} target="_blank" rel="noreferrer" className={buttonClass('outline', 'justify-self-start')}>
        Open directions in Google Maps
        <Arrow />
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
        <Arrow />
      </a>
    )
  }
  return (
    <ApiView load={load} skeleton={<div className="h-40 rounded-2xl bg-line motion-safe:animate-pulse" />}>
      {(route) => <RouteView route={route} />}
    </ApiView>
  )
}
