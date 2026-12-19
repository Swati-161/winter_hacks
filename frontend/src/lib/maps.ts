interface Point {
  lat: number
  lng: number
}

const point = ({ lat, lng }: Point) => `${lat},${lng}`

/** Google Maps directions from the user's own location, optionally stopping somewhere first. */
export function directionsUrl(destination: Point, via?: Point): string {
  const url = new URL('https://www.google.com/maps/dir/?api=1')
  url.searchParams.set('destination', point(destination))
  if (via) url.searchParams.set('waypoints', point(via))
  return url.href
}
