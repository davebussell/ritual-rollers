import { test } from 'node:test'
import assert from 'node:assert/strict'
import { GET } from '../app/skateparks.json/route'
import { closestPark, distanceLabel, meetupArea, type Skatepark } from '../lib/skateparks'
import { PARKS } from '../lib/parks'
import { SPOTS } from '../lib/spots-index'

test('wheel index includes mapped and featured skateparks, excluding bike-only parks and duplicate OSM links', async () => {
  const parks: Skatepark[] = await GET().json()
  const paths = new Set(parks.map(p => p.href))
  assert.equal(paths.size, parks.length)
  assert.ok(parks.every(p => Number.isFinite(p.lat) && Number.isFinite(p.lng)))
  const mapped = new Set(PARKS.filter(p => p.kind === 'skate').map(p => '/parks/' + p.id))
  const featured = new Set(SPOTS.map(s => '/spots/' + s.slug))
  assert.ok(parks.every(p => mapped.has(p.href) || featured.has(p.href)))
  for (const s of SPOTS) {
    if (s.kind === 'park' || s.kind === 'indoor') {
      assert.equal(paths.has('/spots/' + s.slug), s.disciplines.some(d => ['skateboard','roller','inline','scooter'].includes(d)))
      if (s.osm && paths.has('/spots/' + s.slug)) assert.ok(!paths.has('/parks/' + s.osm))
    }
  }
  const nearest = closestPark(parks, 45.64, -75.93)
  assert.equal(nearest?.href, '/parks/w1084315300')
  assert.equal(distanceLabel(nearest!.km), '780 m')
  assert.equal(closestPark([], 0, 0), null)
  assert.equal(closestPark(parks, NaN, 0), null)
})

test('rider requests use only public park paths ordered from a park within 40 km', () => {
  const parks: Skatepark[] = [1, 0.15, 0, 0.02].map((lat, i) => ({
    lat, lng: -75, name: 'Park', place: 'Test', href: '/parks/w' + i, only: i === 2 ? 'board' : undefined,
  }))
  assert.equal(closestPark(parks, 0, -75, 'skates')?.href, '/parks/w3')
  assert.equal(closestPark(parks, 0, -75, 'board')?.href, '/parks/w2')
  assert.deepEqual(meetupArea(parks, '/parks/w2'), ['/parks/w2', '/parks/w3', '/parks/w1'])
  assert.deepEqual(meetupArea(parks, '/parks/w5'), [])
})
