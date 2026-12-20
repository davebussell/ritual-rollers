import { PARKS } from '@/lib/parks'
import { SPOTS, COUNTRY_LABEL } from '@/lib/spots-index'
import { fits, wheelById } from '@/lib/wheels'
import type { Skatepark } from '@/lib/skateparks'

// One public, cacheable park list fetched only when the wheel is tapped. No per-rider requests here.
export const dynamic = 'force-static'

export function GET() {
  const list: Skatepark[] = []
  const featured = new Set<string>()
  const mapped = new Set(PARKS.filter(p => p.kind === 'skate').map(p => p.id))
  for (const s of SPOTS) {
    if (!['park', 'indoor', 'plaza', 'bowl', 'diy'].includes(s.kind)) continue
    if (!['park', 'indoor'].includes(s.kind) && !(s.osm && mapped.has(s.osm)) && !/skate(?:board)? ?park/i.test(s.name)) continue
    const board = fits(s.disciplines, wheelById('board'))
    const skates = fits(s.disciplines, wheelById('skates'))
    if (!board && !skates) continue
    if (s.osm) featured.add(s.osm)
    list.push({
      name: s.name, href: `/spots/${s.slug}`, lat: s.lat, lng: s.lng, place: `${s.city}, ${s.region}`,
      only: board && skates ? undefined : board ? 'board' : 'skates',
    })
  }
  const spots = list.slice()
  for (const p of PARKS) {
    if (p.kind !== 'skate' || featured.has(p.id)) continue
    // Use the same featured-location tolerance as the park directory.
    if (spots.some(s => Math.abs(s.lat - p.lat) < 0.0006 && Math.abs(s.lng - p.lng) < 0.0008)) continue
    list.push({
      name: p.name || 'Skatepark', href: `/parks/${p.id}`, lat: p.lat, lng: p.lng,
      place: [p.city, p.region, COUNTRY_LABEL[p.cc]].filter(Boolean).join(', '),
    })
  }
  return Response.json(list)
}
