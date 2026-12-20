// This module runs on the rider's device. Its only input beyond the photo's coordinates
// is the same static public map for everyone, never a request centred on a photo.
export interface PhotoSpot {
  href: string
  name: string
  place: string
  lat: number
  lng: number
  osm?: string         // explicit OSM link for a featured spot
  alias?: boolean       // another featured page at an identical OSM pin, for manual search only
  radius?: number      // maximum distance from pin to any vertex, in metres
  outlines?: number[][] // closed rings, flat [east, north, east, north, ...] in metres from pin
  tracks?: number[][]   // open trails and tracks in the same format
}

export type PhotoMatch = { spot: PhotoSpot; reason: string; confident: boolean }

// Local projection, also used to pack the public geometry at build time.
export function offsetMetres(spot: PhotoSpot, lat: number, lng: number) {
  return [(lng - spot.lng) * 111195 * Math.cos(spot.lat * Math.PI / 180), (lat - spot.lat) * 111195]
}

function measure(paths: number[][] | undefined, x: number, y: number, polygons = false) {
  let distance = Infinity, inside = false
  for (const path of paths ?? []) {
    let crossed = false
    for (let i = 2; i < path.length; i += 2) {
      const ax = path[i - 2], ay = path[i - 1], dx = path[i] - ax, dy = path[i + 1] - ay
      if (polygons && (ay > y) !== (path[i + 1] > y) && x < ax + (y - ay) * dx / dy) crossed = !crossed
      // Project onto the segment, including its endpoints, so long straight stretches still match.
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)))
      distance = Math.min(distance, Math.hypot(x - ax - t * dx, y - ay - t * dy))
    }
    if (crossed) inside = true
  }
  return { distance, inside }
}

export function matchPhoto(spots: PhotoSpot[], lat: number, lng: number): PhotoMatch[] {
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return []
  const hits: (PhotoMatch & { distance: number; pin: number })[] = []
  for (const spot of spots) {
    const reach = (spot.radius ?? 0) + 60
    if (spot.alias || Math.abs(lat - spot.lat) * 111195 > reach) continue
    const [x, y] = offsetMetres(spot, lat, lng)
    const pin = Math.hypot(x, y)
    if (pin > reach) continue
    const area = measure(spot.outlines, x, y, true)
    const track = measure(spot.tracks, x, y).distance
    const edge = Math.min(area.distance, track)
    // An outline or trail is more useful than its centre, which can even lie outside the park.
    const distance = area.inside ? 0 : Number.isFinite(edge) ? edge : pin
    if (!(distance <= 60)) continue
    const reason = track <= 12 ? 'Near a mapped trail or track'
      : area.inside ? 'Inside the mapped park boundary'
      : !Number.isFinite(edge) ? 'Near the map pin'
      : track < area.distance ? 'Near a mapped trail or track' : 'Near the park boundary'
    // Large outlines can include other facilities. Only preselect on stronger evidence.
    const confident = track <= 12 || (area.inside && (spot.radius ?? 0) <= 150) ||
      (!Number.isFinite(edge) && pin <= 15)
    hits.push({ spot, reason, confident, distance, pin })
  }
  hits.sort((a, b) => a.distance - b.distance || Number(b.confident) - Number(a.confident) || a.pin - b.pin)
  return hits.map(({ spot, reason, confident, distance }, i) => ({
    spot, reason, confident: i === 0 && confident && (!hits[1] || hits[1].distance > distance + 25),
  }))
}
