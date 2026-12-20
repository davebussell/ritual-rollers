'use client'

import Link from 'next/link'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Users } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { disciplineList } from '@/lib/sports'
import { meetupArea, type Skatepark } from '@/lib/skateparks'

type Action = 'status' | 'start' | 'invite' | 'cancel' | 'accept' | 'decline' | 'stop'
type Invitation = { token: string; shared: string[] }
type Match =
  | { state: 'guest' | 'profile' | 'idle' | 'offline' | 'limited' }
  | { state: 'looking'; park: string; candidate?: Invitation & { park: string } }
  | (Invitation & { state: 'incoming' | 'outgoing' | 'matched'; park: string; meeting: string; username?: string; display_name?: string })

// Only the opt-in RPC can return matches. Never infer availability from a profile, plan or sample.
async function request(action: Action, near: string[], park?: string, token?: string): Promise<Match> {
  const client = createClient()
  const { data: { session } } = await client.auth.getSession()
  if (!session || session.user.is_anonymous) return { state: 'guest' }
  const { data, error } = await client.rpc('wheel_match', {
    p_action: action, p_near: near, p_park: park, p_adult: action === 'start', p_token: token,
  }).abortSignal(AbortSignal.timeout(6000))
  if (error || !data?.state) return { state: 'offline' }
  return data
}

// Anyone can withdraw an earlier opt-in without sharing device location again.
export function StopMatching() {
  const [label, setLabel] = useState('Stop looking for a riding buddy')
  async function stop() {
    setLabel('Stopping…')
    const result = await request('stop', []).catch(() => null)
    setLabel(result?.state === 'idle' ? 'Search stopped' : 'Couldn’t stop your search. Try again')
  }
  return <button type="button" className="prose-link text-sm" disabled={label === 'Stopping…'} onClick={stop}>{label}</button>
}

export default function RiderMatch({ park, parks }: { park: Skatepark; parks: Skatepark[] }) {
  const [match, setMatch] = useState<Match>()
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const current = useRef<symbol | null>(null)
  const area = useRef<string[]>([])

  const update = useCallback(async (action: Action, token?: string) => {
    const id = Symbol()
    current.current = id
    if (action !== 'status') setBusy(true)
    if (action === 'start') area.current = meetupArea(parks, park.href)
    try {
      let result = await request(action, area.current, action === 'start' ? park.href : undefined, token)
      if (id !== current.current) return
      // Reopening the wheel restores the rider's chosen park, even if they have moved.
      if ('park' in result && area.current[0] !== result.park) {
        area.current = meetupArea(parks, result.park)
        if (result.state === 'looking' && area.current.length) result = await request('status', area.current)
      }
      if (id !== current.current) return
      if (result.state === 'limited') {
        setNotice('You’ve sent 10 invites this hour. Try again later.')
        return
      }
      if (action !== 'status') setNotice('')
      if (!('park' in result)) area.current = []
      setMatch(result)
    } catch {
      if (id === current.current) setMatch({ state: 'offline' })
    } finally {
      if (id === current.current) setBusy(false)
    }
  }, [park.href, parks])

  useEffect(() => {
    const client = createClient()
    const { data } = client.auth.onAuthStateChange(event => {
      if (event === 'SIGNED_OUT') {
        current.current = null
        area.current = []
        setBusy(false)
        setMatch({ state: 'guest' })
      }
    })
    void update('status')
    return () => { current.current = null; data.subscription.unsubscribe() }
  }, [update])

  const active = match && 'park' in match
  useEffect(() => {
    if (!active || busy) return
    const refresh = () => { if (!document.hidden) void update('status') }
    const timer = setInterval(refresh, 15000)
    document.addEventListener('visibilitychange', refresh)
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', refresh) }
  }, [active, busy, update])

  const candidate = match?.state === 'looking' ? match.candidate : undefined
  const invite = match && 'meeting' in match ? match : undefined
  const target = invite?.meeting ?? candidate?.park
  const meeting = target && parks.find(p => p.href === target)
  const shared = invite?.shared ?? candidate?.shared
  const home = active && parks.find(p => p.href === match.park)
  const button = (label: string, action: Action, token?: string, secondary = false) => (
    <button type="button" className={`btn ${secondary ? 'btn-ghost' : 'btn-curb'}`} disabled={busy}
      onClick={() => update(action, token)}>{label}</button>
  )

  return (
    <section className="border-t border-concrete-2 bg-concrete/60 p-5 text-[15px]">
      <h3 className="mb-2 flex items-center gap-2 text-lg font-extrabold"><Users size={19} aria-hidden />Looking to rip?</h3>
      <div aria-live="polite" className="space-y-3">
        {!match && <p>Checking rider availability…</p>}
        {(match?.state === 'guest' || match?.state === 'profile') && <>
          <p>Save your profile and turn on “List me on Riders” to match with someone nearby who rides what you ride.</p>
          <Link href="/me" className="btn btn-dark">{match.state === 'guest' ? 'Sign in and set up your profile' : 'Edit your rider profile'}</Link>
        </>}
        {match?.state === 'offline' && <>
          <p>Rider matching is unavailable. An earlier search may still be active for up to an hour.</p>
          {button('Check again', 'status', undefined, true)}
        </>}
        {match?.state === 'idle' && <>
          <p>Look for a rider who shares your activity for the next hour. Other riders can see this park as a meeting point. This invite shares names only after you both agree.</p>
          {button('I’m 18+ · Find a rider', 'start')}
        </>}
        {active && <>
          {match.state === 'looking' && !candidate && <p>No match yet within 40 km of {home ? home.name : 'your park'}. Leave this open or tap the wheel again to check.</p>}
          {candidate && <p>The closest rider who shares your activity is looking for company.</p>}
          {invite?.state === 'incoming' && <p>A rider wants to meet at the park below. Accept to share your profiles.</p>}
          {invite?.state === 'outgoing' && <p>Invite sent. Waiting for the other rider to accept.</p>}
          {invite?.state === 'matched' && invite.username && <p>Ride with <Link className="prose-link font-bold" href={`/riders/${encodeURIComponent(invite.username)}`}>{invite.display_name ?? invite.username}</Link>. Meet at the park entrance.</p>}
          {meeting && <div>
            <Link href={meeting.href} prefetch={false} className="prose-link font-bold">{meeting.name} · {meeting.place}</Link>
            {shared && <p className="mt-1 text-sm">In common · {disciplineList(shared, 'label')}</p>}
          </div>}
          <div className="flex flex-wrap items-center gap-2">
            {candidate && meeting && button('Invite to ride', 'invite', candidate.token)}
            {invite?.state === 'incoming' && <>{meeting && button('Accept', 'accept', invite.token)}{button('Decline', 'decline', invite.token, true)}</>}
            {invite?.state === 'outgoing' && button('Cancel invite', 'cancel', invite.token, true)}
            <button type="button" disabled={busy} onClick={() => update('stop')} className="min-h-10 font-bold text-pool underline">{invite?.state === 'matched' ? 'End match' : 'Stop looking'}</button>
          </div>
        </>}
        {notice && <p role="alert">{notice}</p>}
      </div>
    </section>
  )
}
