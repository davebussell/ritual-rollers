'use client'

import { useId, useRef, useState } from 'react'
import Link from 'next/link'
import { Camera, MapPin, Navigation, X } from 'lucide-react'
import Wheel from '@/components/Wheel'
import RiderMatch from '@/components/RiderMatch'
import { closestPark, distanceLabel, type Skatepark } from '@/lib/skateparks'
import type { WheelValue } from '@/components/WheelPicker'

let index: Skatepark[] | undefined
async function skateparks() {
  if (index) return index
  const res = await fetch('/skateparks.json', { signal: AbortSignal.timeout(10000) })
  if (!res.ok) throw new Error()
  const parks: Skatepark[] = await res.json()
  if (!Array.isArray(parks) || !parks.length) throw new Error()
  index = parks
  return parks
}

type Result = { parks: Skatepark[]; park: Skatepark & { km: number } }

export default function WheelFinder({ wheel, size = 30 }: { wheel: WheelValue | null; size?: number }) {
  const id = useId()
  const dialog = useRef<HTMLDialogElement>(null)
  const generation = useRef(0)
  const [result, setResult] = useState<Result | null>(null)
  const [error, setError] = useState('')
  const close = () => dialog.current?.close()

  function find() {
    const attempt = ++generation.current
    setResult(null)
    setError('')
    dialog.current?.showModal()
    const fail = (message: string) => { if (attempt === generation.current) setError(message) }
    if (!navigator.geolocation) return fail('Location isn’t available in this browser.')
    try {
      navigator.geolocation.getCurrentPosition(async ({ coords }) => {
        if (attempt !== generation.current) return
        try {
          const parks = await skateparks()
          const park = closestPark(parks, coords.latitude, coords.longitude, wheel)
          if (!park) return fail('We couldn’t find a skatepark for this location.')
          if (attempt === generation.current) setResult({ parks, park })
        } catch { fail('We couldn’t load the skatepark list. Check your connection and try again.') }
      }, e => fail(e.code === 1 ? 'Location is off. Allow location in your browser or search by city.'
        : e.code === 3 ? 'Finding your location took too long.' : 'We couldn’t get your location.'),
      { timeout: 12000, maximumAge: 60000, enableHighAccuracy: true })
    } catch { fail('Your browser couldn’t share your location.') }
  }

  const park = result?.park
  return (
    <>
      <button type="button" aria-haspopup="dialog" aria-label="Find the closest skatepark and a riding buddy"
        title="Find the closest skatepark and a riding buddy" onClick={find}
        className="-m-[7px] inline-flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-full hover:bg-flyer/15 focus-visible:outline-curb">
        <Wheel size={size} />
      </button>
      <dialog ref={dialog} aria-labelledby={id} data-clarity-mask="true"
        onClose={() => { ++generation.current; setResult(null); setError('') }}
        onClick={e => { if (e.target === e.currentTarget) close() }}
        className="m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-md overflow-y-auto overscroll-contain rounded-2xl bg-flyer text-left text-asphalt shadow-xl backdrop:bg-black/55">
        <div onClick={e => { if ((e.target as Element).closest('a')) close() }}>
          <div className="flex items-center justify-between gap-2 bg-curb py-2 pr-2 pl-5">
            <h2 className="flex items-center gap-2 text-[16px] font-extrabold" id={id}><MapPin size={19} aria-hidden />Closest skatepark</h2>
            <button type="button" onClick={close} className="grid size-11 place-items-center rounded-full hover:bg-asphalt/10" aria-label="Close finder"><X size={22} /></button>
          </div>
          <div className="p-5" role="status">
            {park ? <>
              <h3 className="h-section text-[23px] text-balance [overflow-wrap:anywhere]">{park.name}</h3>
              <p className="mt-2 text-[15px] text-asphalt-2"><b>{distanceLabel(park.km)}</b> away in a straight line · {park.place}</p>
              {park.km > 100 && <p className="mt-2 text-sm">This is the closest park we list in Canada, the US and Mexico.</p>}
              {wheel === 'bike' && <p className="mt-2 text-sm">Check whether bikes are allowed at this skatepark.</p>}
              <div className="mt-4 flex flex-wrap gap-2">
                <Link href={park.href} className="btn btn-dark" prefetch={false}>View park</Link>
                <a className="btn btn-ghost" href={`https://www.google.com/maps/dir/?api=1&destination=${park.lat},${park.lng}`} rel="noreferrer"><Navigation size={16} aria-hidden />Directions</a>
              </div>
              <Link href={`${park.href}#photos`} prefetch={false} className="mt-4 inline-flex items-center gap-2 text-[15px] font-bold text-pool hover:underline"><Camera size={18} aria-hidden />Add a park photo</Link>
            </> : error ? <>
              <p>{error}</p>
              <div className="mt-4 flex flex-wrap gap-2">
                <Link href="/cities" className="btn btn-dark">Search by city</Link>
                <button type="button" className="btn btn-ghost" onClick={find}>Try again</button>
              </div>
            </> : <>
              <p className="font-bold">Finding your nearest park…</p>
              <p className="mt-1 text-[15px] text-muted">Your coordinates stay on this device.</p>
              <Link href="/cities" className="prose-link mt-3 inline-block font-semibold">Search by city instead</Link>
            </>}
          </div>
          {result && <RiderMatch park={result.park} parks={result.parks} />}
        </div>
      </dialog>
    </>
  )
}
