import type { Metadata } from 'next'
import Link from 'next/link'
import RiderGate from '@/components/RiderGate'
import { getMe } from '@/lib/me'
import { riderActivities } from '@/lib/rider-profile'
import { RiderRow } from '@/components/Rows'
import { Empty } from '@/components/bits'
import { ridersFor } from '@/lib/riders'
import { CITIES, cityBySlug } from '@/lib/cities'
import { getWheel } from '@/lib/wheel-server'
import { WheelNote } from '@/components/WheelPicker'
import { DISCIPLINES } from '@/lib/sports'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = {
  title: 'Riders looking for people to ride with',
  description: 'Skaters, roller skaters, BMX and bike riders who want company: new in town, starting late, or looking for a crew.',
  alternates: { canonical: '/riders' },
  robots: { index: false, follow: true },
}

function href(params: Record<string, string | undefined>): string {
  const q = new URLSearchParams(Object.entries(params).filter(([, v]) => v) as [string, string][])
  const s = q.toString()
  return s ? `/riders?${s}` : '/riders'
}

export default async function RidersPage({ searchParams }: { searchParams: Promise<{ city?: string; ride?: string }> }) {
  const sp = await searchParams
  const [{ wheel }, me] = await Promise.all([getWheel(), getMe()])
  const activities = riderActivities(me?.profile, wheel?.disciplines)
  const rideOptions = DISCIPLINES.filter(d => activities.includes(d.id))
  const city = sp.city ? cityBySlug(sp.city) : undefined
  const ride = rideOptions.some(d => d.id === sp.ride) ? sp.ride : undefined
  const riders = await ridersFor({ city: city?.slug, discipline: ride, disciplines: wheel?.disciplines }, 60)
  const base = { city: city?.slug, ride }
  if (riders === null) return <RiderGate next={href({ city: city?.slug, ride: DISCIPLINES.find(d => d.id === sp.ride)?.id })} />

  return (
    <div className="mx-auto max-w-6xl px-4 pt-10 sm:px-6">
      <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
        <div className="max-w-2xl">
          <h1 className="h-display text-[34px] sm:text-[48px]">Riders</h1>
          <p className="mt-3 text-[17px] text-asphalt-2">
            These riders want company and share at least one activity with you.
          </p>
          {wheel && <div className="mt-3"><WheelNote label={wheel.lower} /></div>}
        </div>
        <Link href="/me" className="btn btn-curb shrink-0">Edit your profile</Link>
      </div>

      <form action="/riders" className="mt-8 flex flex-wrap items-center gap-2">
        <label htmlFor="city" className="sr-only">City</label>
        <select id="city" name="city" defaultValue={city?.slug ?? ''} className="field !w-auto !rounded-full !py-2 !text-[15px] font-semibold">
          <option value="">Everywhere</option>
          {CITIES.filter(c => c.metro).sort((a, b) => a.name.localeCompare(b.name)).map(c => <option key={c.slug} value={c.slug}>{c.name}</option>)}
        </select>
        {ride && <input type="hidden" name="ride" value={ride} />}
        <button type="submit" className="btn btn-dark !py-2.5">Show</button>
      </form>
      <div className="mt-3 flex flex-wrap gap-2">
        <Link href={href({ ...base, ride: undefined })} className="chip" aria-current={!ride ? 'page' : undefined}>All my rides</Link>
        {rideOptions.map(d => <Link key={d.id} href={href({ ...base, ride: d.id })} className="chip" aria-current={ride === d.id ? 'page' : undefined}>{d.label}</Link>)}
      </div>

      <div className="mt-8">
        {!activities.length ? (
          <Empty>Your profile has no activities for this wheel. Choose another wheel or <Link href="/me" className="prose-link font-semibold">update your profile</Link>.</Empty>
        ) : riders.length ? (
          <div className="rows panel px-4 sm:px-5 md:columns-2 md:gap-10 md:[&>*]:break-inside-avoid">{riders.map(r => <RiderRow key={r.username} r={r} />)}</div>
        ) : (
          <Empty>No matching riders{city ? ` in ${city.name}` : ''} yet.</Empty>
        )}
      </div>
    </div>
  )
}
