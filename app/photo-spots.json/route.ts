import { readFileSync } from 'node:fs'
import { PARKS, parkName } from '@/lib/parks'
import { nearestCity } from '@/lib/cities'
import { SPOTS, COUNTRY_LABEL } from '@/lib/spots-index'
import { linesFor, type ParkLines } from '@/lib/lines'
import { offsetMetres, type PhotoSpot } from '@/lib/photo-spots'

// One public file, assembled at build time from the same OpenStreetMap data as the 3D maps.
export const dynamic = 'force-static'

function addGeometry(spot: PhotoSpot, id: string) {
  if (!linesFor(id)) return
  const data: ParkLines = JSON.parse(readFileSync(/* turbopackIgnore: true */ `public/lines/${id}.json`, 'utf8'))
  function pack(coords: [number, number][]) {
    const path: number[] = []
    for (const [lng, lat] of coords) {
      const [x, y] = offsetMetres(spot, lat, lng).map(Math.round)
      if (x === path[path.length - 2] && y === path[path.length - 1]) continue
      path.push(x, y)
      spot.radius = Math.max(spot.radius ?? 0, Math.ceil(Math.hypot(x, y)))
    }
    return path
  }
  for (const ring of data.outline) {
    const path = pack(ring)
    if (path.length >= 8) (spot.outlines ??= []).push(path)
  }
  if (!data.fromOutline) for (const line of data.lines) {
    if (line.kind === 'path') continue
    const path = pack(line.c)
    if (path.length >= 4) (spot.tracks ??= []).push(path)
  }
}

export function GET() {
  const list: PhotoSpot[] = []
  const featured = new Map<string, PhotoSpot>()
  const unlinked: PhotoSpot[] = []
  for (const s of SPOTS) {
    const spot: PhotoSpot = {
      name: s.name, href: `/spots/${s.slug}`, osm: s.osm, lat: s.lat, lng: s.lng, place: `${s.city}, ${s.region}`,
    }
    list.push(spot)
    if (!s.osm) { unlinked.push(spot); continue }
    const previous = featured.get(s.osm)
    if (previous && s.kind !== 'park') spot.alias = true
    else {
      if (previous) previous.alias = true
      featured.set(s.osm, spot)
    }
  }
  // Some researched spots use the same coordinates but have no explicit OSM link.
  // Keep the richer listing and attach the geometry, including neighbouring track sections.
  for (const p of PARKS) {
    let spot = featured.get(p.id) ?? unlinked.find(s =>
      Math.abs(s.lat - p.lat) < 0.00023 && Math.hypot(...offsetMetres(s, p.lat, p.lng)) <= 25)
    if (!spot) {
      // Many park pins have no name or address. A nearby hub is a landmark, not the park's city.
      const hub = p.city ? null : nearestCity(p.lat, p.lng)
      const nearby = hub?.country === p.cc
        ? (hub.distanceKm < 1 ? `Near ${hub.name}` : `${Math.round(hub.distanceKm)} km from ${hub.name}`)
        : null
      spot = {
        name: parkName(p), href: `/parks/${p.id}`, lat: p.lat, lng: p.lng,
        place: [p.city || nearby, p.region, COUNTRY_LABEL[p.cc]].filter(Boolean).join(', '),
      }
      list.push(spot)
    }
    addGeometry(spot, p.id)
  }
  return Response.json(list, { headers: { Link: '<https://www.openstreetmap.org/copyright>; rel="license"' } })
}
