// Supabase calls must never hold a page. On 9 December 2026 the Supabase project was paused, and city pages took 7 s and
// spot pages 14 s, though every read already falls back to samples. The cause: the PostgREST client retries a GET that
// fails on the network three times, waiting 1, 2 and 4 seconds (7 s per query; spot pages run two in turn), and
// supabase-js has no setting to turn that off for a whole client.
//
// This fetch, given to every server-side Supabase client, makes a failure final: each call gives up after TIMEOUT_MS,
// every failure is raised as an AbortError (the one error PostgREST does not retry), and after a timeout, a network
// failure or a gateway error this server skips Supabase for COOL_OFF_MS, so the next pages show their samples at once.

export interface GuardOptions { timeoutMs?: number; coolOffMs?: number; fetchImpl?: typeof fetch; now?: () => number }

/** Status codes that mean the project, not the request, is the problem (540: project paused, 544: gateway timeout). */
const DOWN_STATUS = new Set([502, 503, 504, 520, 540, 544])

/** An error PostgREST will not retry. */
function giveUp(message: string): Error {
  const e = new Error(message)
  e.name = 'AbortError'
  return e
}

export function makeGuardedFetch(opts: GuardOptions = {}) {
  const timeoutMs = opts.timeoutMs ?? 2500
  const coolOffMs = opts.coolOffMs ?? 60 * 1000
  const now = opts.now ?? Date.now
  let downUntil = 0
  const trip = () => { downUntil = now() + coolOffMs }

  const guarded: typeof fetch = async (input, init) => {
    if (now() < downUntil) throw giveUp('Supabase skipped: it failed to answer moments ago')
    const timer = new AbortController()
    const t = setTimeout(() => timer.abort(), timeoutMs)
    const signal = init?.signal ? AbortSignal.any([init.signal, timer.signal]) : timer.signal
    try {
      const res = await (opts.fetchImpl ?? fetch)(input, { ...init, signal })
      if (DOWN_STATUS.has(res.status)) trip()
      return res
    } catch (e) {
      // The caller's own abort is not Supabase being down: pass it on as it came.
      if (init?.signal?.aborted) throw e
      trip()
      throw giveUp(timer.signal.aborted ? `Supabase did not answer within ${timeoutMs} ms` : `Supabase unreachable: ${(e as Error)?.message ?? e}`)
    } finally {
      clearTimeout(t)
    }
  }
  return { fetch: guarded, isDown: () => now() < downUntil }
}

/** One guard per server instance, shared by every Supabase client it makes. */
export const supabaseGuard = makeGuardedFetch()
