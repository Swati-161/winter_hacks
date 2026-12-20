import { useState } from 'react'

const WIDTH = 600
const HEIGHT = 320
const TILE = 256

export interface MapPoint {
  lat: number
  lng: number
}

export interface StreetMarker {
  point: MapPoint
  label: string
  kind: 'pickup' | 'dropoff' | 'volunteer'
}

function world(point: MapPoint, zoom: number) {
  const scale = TILE * 2 ** zoom
  const lat = Math.max(-85, Math.min(85, point.lat)) * (Math.PI / 180)
  return {
    x: ((point.lng + 180) / 360) * scale,
    y: ((1 - Math.log(Math.tan(lat) + 1 / Math.cos(lat)) / Math.PI) / 2) * scale,
  }
}

function chooseZoom(points: MapPoint[]) {
  for (let zoom = 16; zoom >= 2; zoom -= 1) {
    const projected = points.map((point) => world(point, zoom))
    const spanX = Math.max(...projected.map((point) => point.x)) - Math.min(...projected.map((point) => point.x))
    const spanY = Math.max(...projected.map((point) => point.y)) - Math.min(...projected.map((point) => point.y))
    if (spanX <= WIDTH - 120 && spanY <= HEIGHT - 100) return zoom
  }
  return 2
}

/** Street map drawn with OpenStreetMap tiles, with the route and markers on top. */
export function StreetMap({
  points,
  line,
  markers,
  label,
  badge,
}: {
  points: MapPoint[]
  line: MapPoint[]
  markers: StreetMarker[]
  label: string
  badge?: string
}) {
  const [failedTiles, setFailedTiles] = useState<string[]>([])
  const failed = failedTiles.length > 0
  const all = [...points, ...line, ...markers.map((marker) => marker.point)]
  const zoom = chooseZoom(all.length ? all : [{ lat: 28.61, lng: 77.21 }])
  const projected = (all.length ? all : [{ lat: 28.61, lng: 77.21 }]).map((point) => world(point, zoom))
  const centerX = (Math.min(...projected.map((point) => point.x)) + Math.max(...projected.map((point) => point.x))) / 2
  const centerY = (Math.min(...projected.map((point) => point.y)) + Math.max(...projected.map((point) => point.y))) / 2
  const left = centerX - WIDTH / 2
  const top = centerY - HEIGHT / 2
  const place = (point: MapPoint) => {
    const position = world(point, zoom)
    return { x: position.x - left, y: position.y - top }
  }

  const count = 2 ** zoom
  const tiles: { key: string; x: number; y: number; url: string }[] = []
  for (let tx = Math.floor(left / TILE); tx <= Math.floor((left + WIDTH) / TILE); tx += 1) {
    for (let ty = Math.floor(top / TILE); ty <= Math.floor((top + HEIGHT) / TILE); ty += 1) {
      if (ty < 0 || ty >= count) continue
      const wrapped = ((tx % count) + count) % count
      tiles.push({
        key: `${zoom}-${tx}-${ty}`,
        x: tx * TILE - left,
        y: ty * TILE - top,
        url: `https://tile.openstreetmap.org/${zoom}/${wrapped}/${ty}.png`,
      })
    }
  }

  const linePoints = line
    .map((point) => {
      const { x, y } = place(point)
      return `${x.toFixed(1)},${y.toFixed(1)}`
    })
    .join(' ')

  return (
    <div className="relative overflow-hidden rounded-2xl border border-line bg-surface-alt" style={{ aspectRatio: `${WIDTH} / ${HEIGHT}` }}>
      <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} role="img" aria-label={label} className="absolute inset-0 h-full w-full">
        {tiles.map((tile) => (
          <image
            key={tile.key}
            href={tile.url}
            x={tile.x}
            y={tile.y}
            width={TILE}
            height={TILE}
            onError={() => setFailedTiles((current) => (current.includes(tile.key) ? current : [...current, tile.key]))}
          />
        ))}
        {linePoints && (
          <polyline
            points={linePoints}
            fill="none"
            stroke="#2563eb"
            strokeWidth={5}
            strokeLinejoin="round"
            strokeLinecap="round"
            opacity={0.9}
          />
        )}
        {markers.map((marker) => {
          const { x, y } = place(marker.point)
          if (marker.kind === 'volunteer') {
            return (
              <g key={`${marker.kind}-${marker.label}`}>
                <circle cx={x} cy={y} r={13} fill="#2563eb" stroke="white" strokeWidth={3}>
                  <title>{marker.label}</title>
                </circle>
                <path d={`M${x - 6} ${y + 3} h12 v-4 h-3 l-2 -3 h-3 l-1 3 h-3 z`} fill="white" />
              </g>
            )
          }
          return (
            <g key={`${marker.kind}-${marker.label}`}>
              <circle
                cx={x}
                cy={y}
                r={9}
                fill={marker.kind === 'pickup' ? '#1f2937' : '#2f8a4e'}
                stroke="white"
                strokeWidth={3}
              >
                <title>{marker.label}</title>
              </circle>
              <text
                x={x + 13}
                y={y + 5}
                fontSize={14}
                fontWeight={700}
                stroke="white"
                strokeWidth={4}
                paintOrder="stroke"
                fill="#1f2937"
              >
                {marker.label}
              </text>
            </g>
          )
        })}
      </svg>
      {badge && (
        <span className="absolute top-3 left-3 rounded-lg bg-white/95 px-3 py-1.5 text-sm font-semibold shadow">
          {badge}
        </span>
      )}
      <a
        href="https://www.openstreetmap.org/copyright"
        target="_blank"
        rel="noreferrer"
        className="absolute right-1 bottom-1 rounded bg-white/90 px-1 text-[10px] text-muted"
      >
        © OpenStreetMap contributors
      </a>
      {failed && (
        <p className="absolute right-3 bottom-6 rounded bg-white/95 px-2 py-1 text-xs text-muted">
          Street tiles could not load. The route and markers are still shown.
        </p>
      )}
    </div>
  )
}
