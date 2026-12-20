import { haversineKm } from '@/lib/geo'

export interface Skatepark {
  href: string
  lat: number
  lng: number
  name: string
  place: string
  only?: 'board' | 'skates'
}

export function closestPark(parks: Skatepark[], lat: number, lng: number, wheel?: string | null) {
  let best: (Skatepark & { km: number }) | null = null
  for (const park of parks) {
    if (park.only && (wheel === 'board' || wheel === 'skates') && park.only !== wheel) continue
    const km = haversineKm(lat, lng, park.lat, park.lng)
    if (Number.isFinite(km) && (!best || km < best.km)) best = { ...park, km }
  }
  return best
}

// Rank from the selected public park. Never transmit the rider's position or a GPS-derived ranking.
export function meetupArea(parks: Skatepark[], href: string) {
  const home = parks.find(p => p.href === href)
  if (!home) return []
  return parks.map(p => ({ href: p.href, km: haversineKm(home.lat, home.lng, p.lat, p.lng) }))
    .filter(p => p.km <= 40)
    .sort((a, b) => a.km - b.km)
    .slice(0, 256).map(p => p.href)
}

export function distanceLabel(km: number) {
  if (km < 0.05) return 'Under 50 m'
  if (km < 1) return `${Math.round(km * 100) * 10} m`
  return `${km < 10 ? km.toFixed(1) : Math.round(km)} km`
}
