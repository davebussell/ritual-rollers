// npx tsx --test tests/*.test.ts
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createClient } from '@supabase/supabase-js'
import { makeGuardedFetch } from '../lib/supabase/fetch'

const hang: typeof fetch = (_input, init) => new Promise((_resolve, reject) => {
  init?.signal?.addEventListener('abort', () => reject(init.signal?.reason ?? new Error('aborted')))
})
const refused: typeof fetch = async () => { throw new TypeError('fetch failed') }

test('a query to an unreachable project fails at once instead of after 1 + 2 + 4 s of retries', async () => {
  const g = makeGuardedFetch({ fetchImpl: refused })
  const supabase = createClient('https://x.supabase.co', 'key', { global: { fetch: g.fetch }, auth: { persistSession: false } })
  const t0 = Date.now()
  const { data, error } = await supabase.from('profiles').select('id').limit(1)
  assert.ok(Date.now() - t0 < 500, `took ${Date.now() - t0} ms`)
  assert.equal(data, null)
  assert.ok(error)
})

test('a call that hangs gives up after the timeout, and the next ones are skipped without a network call', async () => {
  let calls = 0
  const g = makeGuardedFetch({ timeoutMs: 50, coolOffMs: 60_000, fetchImpl: (i, init) => { calls++; return hang(i, init) } })
  const t0 = Date.now()
  await assert.rejects(g.fetch('https://x.supabase.co/rest/v1/profiles'), { name: 'AbortError' })
  assert.ok(Date.now() - t0 < 1000, 'gave up quickly')
  assert.equal(g.isDown(), true)
  const t1 = Date.now()
  await assert.rejects(g.fetch('https://x.supabase.co/rest/v1/profiles'), { name: 'AbortError' })
  assert.ok(Date.now() - t1 < 20, 'skipped without waiting')
  assert.equal(calls, 1, 'no second network call while cooling off')
})

test('after the cool-off the guard tries Supabase again', async () => {
  let t = 1_000
  let calls = 0
  const g = makeGuardedFetch({ timeoutMs: 50, coolOffMs: 500, now: () => t, fetchImpl: (i, init) => { calls++; return calls === 1 ? hang(i, init) : Promise.resolve(new Response('[]', { status: 200 })) } })
  await assert.rejects(g.fetch('https://x.supabase.co/rest/v1/a'))
  t += 501
  const res = await g.fetch('https://x.supabase.co/rest/v1/a')
  assert.equal(res.status, 200)
  assert.equal(g.isDown(), false)
})

test('a paused project (540) or a gateway error trips the guard; an ordinary 404 does not', async () => {
  const paused = makeGuardedFetch({ fetchImpl: async () => new Response('paused', { status: 540 }) })
  assert.equal((await paused.fetch('https://x.supabase.co/rest/v1/a')).status, 540)
  assert.equal(paused.isDown(), true)
  const missing = makeGuardedFetch({ fetchImpl: async () => new Response('{}', { status: 404 }) })
  assert.equal((await missing.fetch('https://x.supabase.co/rest/v1/ride_plans')).status, 404)
  assert.equal(missing.isDown(), false)
})

test("the caller's own abort does not mark Supabase as down", async () => {
  const g = makeGuardedFetch({ timeoutMs: 5_000, fetchImpl: hang })
  const ac = new AbortController()
  const p = g.fetch('https://x.supabase.co/rest/v1/a', { signal: ac.signal })
  ac.abort()
  await assert.rejects(p)
  assert.equal(g.isDown(), false)
})
