import type { Metadata } from 'next'
import Link from 'next/link'
import { ATHLETES, eventFits, athleteIn, type EventDiscipline } from '@/lib/events'
import { COUNTRY_LABEL } from '@/lib/spots-index'
import { getWheel } from '@/lib/wheel-server'
import { WheelNote } from '@/components/WheelPicker'
import { AthleteCard } from '@/components/EventBits'
import { Empty } from '@/components/bits'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = {
  title: 'Pro skaters, BMX riders and mountain bikers in Canada, the US and Mexico',
  description: 'Profiles of pro and national-level skateboarders, BMX riders and mountain bikers from Canada, the US and Mexico, with what they are known for and the parks a source shows them riding.',
  alternates: { canonical: '/athletes' },
}

const SPORTS: { id: string; label: string; d: EventDiscipline[] }[] = [
  { id: 'skate', label: 'Skateboarding', d: ['skateboard'] },
  { id: 'bmx', label: 'BMX', d: ['bmx'] },
  { id: 'mtb', label: 'Mountain bike', d: ['mtb'] },
  { id: 'downhill', label: 'Downhill and luge', d: ['downhill', 'street-luge'] },
]
const COUNTRIES = ['CA', 'US', 'MX'] as const

export default async function AthletesPage({ searchParams }: { searchParams: Promise<{ sport?: string; country?: string }> }) {
  const q = await searchParams
  const { wheel } = await getWheel()
  const sport = SPORTS.find(s => s.id === q.sport) ?? null
  const cc = COUNTRIES.find(c => c === String(q.country ?? '').toUpperCase()) ?? null
  const fitting = ATHLETES.filter(a => eventFits(a.disciplines, wheel))
  const list = fitting.filter(a => (!sport || a.disciplines.some(d => sport.d.includes(d))) && (!cc || athleteIn(a, cc)))
    .sort((a, b) => (b.spots?.length ?? 0) - (a.spots?.length ?? 0) || b.results.length - a.results.length || a.name.localeCompare(b.name))
  const href = (s: string | null, c: string | null) => {
    const p = new URLSearchParams(); if (s) p.set('sport', s); if (c) p.set('country', c.toLowerCase())
    const qs = p.toString(); return qs ? `/athletes?${qs}` : '/athletes'
  }
  const chip = (on: boolean) => `rounded-full border px-3.5 py-2 text-[14px] font-semibold ${on ? 'border-asphalt bg-asphalt text-concrete' : 'border-asphalt/20 hover:border-asphalt/50'}`
  return (
    <div className="mx-auto max-w-6xl px-4 pt-10 sm:px-6">
      <h1 className="h-display text-[34px] sm:text-[48px]">Pros</h1>
      <p className="mt-3 max-w-2xl text-[17px] text-asphalt-2">
        {fitting.length} pro and national-level skaters and riders from Canada, the US and Mexico. Each profile comes from contest results,
        federations, team pages and skate and bike media, and shows the parks on this site a source puts them at.
      </p>
      {wheel && <div className="mt-3"><WheelNote label={wheel.lower} /></div>}
      <nav aria-label="Filter pros" className="mt-6 flex flex-col gap-3">
        <div className="flex flex-wrap gap-2">
          <Link href={href(null, cc)} className={chip(!sport)}>All sports</Link>
          {SPORTS.map(s => <Link key={s.id} href={href(s.id, cc)} className={chip(sport?.id === s.id)}>{s.label}</Link>)}
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href={href(sport?.id ?? null, null)} className={chip(!cc)}>All countries</Link>
          {COUNTRIES.map(c => <Link key={c} href={href(sport?.id ?? null, c)} className={chip(cc === c)}>{COUNTRY_LABEL[c]}</Link>)}
        </div>
      </nav>
      <p className="mt-5 text-[14px] text-muted">{list.length} {list.length === 1 ? 'profile' : 'profiles'}{sport ? ` · ${sport.label}` : ''}{cc ? ` · ${COUNTRY_LABEL[cc]}` : ''}</p>
      {list.length ? (
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">{list.map(a => <AthleteCard key={a.slug} a={a} />)}</div>
      ) : (
        <div className="mt-3"><Empty>No profiles match. Try another sport or country.</Empty></div>
      )}
      <p className="mt-8 text-[13px] text-muted">Adults only. Teams change, so sponsors are as the source listed them. See something wrong? Each profile has a report link.</p>
    </div>
  )
}
