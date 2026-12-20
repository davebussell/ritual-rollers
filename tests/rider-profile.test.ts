import { test } from 'node:test'
import assert from 'node:assert/strict'
import { hasRiderProfile, matchesRider, riderActivities } from '../lib/rider-profile'

const rider = { username: 'test.rider', display_name: 'Test Rider', age_confirmed_at: '2026-12-19', disciplines: ['inline', 'bmx'] }

test('discovery requires the form fields even when an account already exists', () => {
  assert.ok(hasRiderProfile(rider))
  for (const profile of [null, {}, { ...rider, display_name: '  ' }, { ...rider, username: 'a' },
    { ...rider, disciplines: ['unknown'] }, { ...rider, age_confirmed_at: null }]) {
    assert.equal(hasRiderProfile(profile), false)
    assert.deepEqual(riderActivities(profile), [])
  }
})

test('rider discovery requires a listed profile and an activity shared under the wheel filter', () => {
  const inline = riderActivities(rider, ['roller', 'inline'])
  assert.deepEqual(inline, ['inline'])
  assert.deepEqual(riderActivities(rider, ['skateboard', 'scooter']), [])
  const listed = { ...rider, open_to_ride: true }
  assert.ok(matchesRider(listed, inline))
  assert.equal(matchesRider({ ...listed, disciplines: ['bmx'] }, inline), false)
  assert.equal(matchesRider({ ...listed, display_name: '' }, inline), false)
  assert.equal(matchesRider({ ...listed, open_to_ride: false }, inline), false)
})
