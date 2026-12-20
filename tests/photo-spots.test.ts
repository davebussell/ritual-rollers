import { test } from 'node:test'
import assert from 'node:assert/strict'
import { GET } from '../app/photo-spots.json/route'
import { matchPhoto, type PhotoSpot } from '../lib/photo-spots'
import { SPOTS } from '../lib/spots-index'

const pin: PhotoSpot = { href: '/parks/w1', name: 'Park', place: 'Test', lat: 0, lng: 0 }

test('pin-only matches stay local and nearby rivals require review', () => {
  assert.equal(matchPhoto([pin], 0, 0)[0].confident, true)
  assert.equal(matchPhoto([pin], 0.0004, 0)[0].confident, false)
  assert.deepEqual(matchPhoto([pin], 0.001, 0), [])
  assert.deepEqual(matchPhoto([pin], NaN, 0), [])
  const second = { ...pin, href: '/parks/w2', lat: 0.00015 }
  const matches = matchPhoto([second, pin], 0, 0)
  assert.equal(matches[0].spot.href, pin.href)
  assert.ok(matches.length === 2 && matches.every(m => !m.confident))
})

test('checks polygon interiors and line segments, never just a radius or bounding box', () => {
  const area = { ...pin, radius: 150, outlines: [[-100,-100, 100,-100, 100,100, -100,-100]] }
  assert.ok(matchPhoto([area], -0.0007, 0.0007)[0].confident)
  assert.deepEqual(matchPhoto([area], 0.0007, -0.0007), [])
  const track = { ...pin, radius: 600, tracks: [[-300, 500, 300, 500]] }
  assert.ok(matchPhoto([track], 500 / 111195, 0)[0].confident)
  assert.deepEqual(matchPhoto([track], 0, 0), [])
  const broad = { ...pin, radius: 800, outlines: [[-500,-500, 500,-500, 500,500, -500,500, -500,-500]] }
  assert.equal(matchPhoto([broad], 0, 0)[0].confident, false)
})

test('public map covers riding spots, collapses duplicate pins and matches a trail far from its park centre', async () => {
  const spots: PhotoSpot[] = await GET().json()
  const paths = new Set(spots.map(s => s.href))
  assert.equal(paths.size, spots.length)
  for (const s of SPOTS) {
    assert.ok(paths.has(`/spots/${s.slug}`))
    if (s.osm) {
      assert.ok(!paths.has(`/parks/${s.osm}`))
      assert.equal(spots.find(p => p.href === `/spots/${s.slug}`)?.osm, s.osm)
    }
  }
  assert.ok(spots.some(s => s.tracks?.length && !s.outlines))
  const matches = (lat: number, lng: number) => matchPhoto(spots, lat, lng).map(m => m.spot.href)
  assert.deepEqual(matches(45.63298, -75.93084), ['/parks/w1084315300'])
  assert.deepEqual(matches(49.2225, -122.99623), ['/spots/metro-skate-park-burnaby'])
  assert.deepEqual(matches(33.98708, -118.47551), ['/spots/venice-beach-skatepark-los-angeles'])
  const trail = matchPhoto(spots, 40.56986, -122.523769)[0]
  assert.equal(trail.spot.href, '/parks/w793624394')
  assert.match(trail.reason, /trail/)
  assert.ok(trail.confident)
  assert.deepEqual(matches(0, 0), [])
})
