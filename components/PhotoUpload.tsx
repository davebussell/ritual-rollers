'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Camera } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import type { Scan, Venue } from '@/lib/photo-scan'
import type { PhotoSpot } from '@/lib/photo-spots'

const PERMISSION = 'I’m 16 or older. I took these photos and allow Ritual Rollers to publish them. Everyone recognisable agreed, and no child is the subject.'
type Item = Scan & { url: string; venue?: Venue; caption: string; selected: boolean }

async function submitPhoto(item: Item, meId: string | null, form: HTMLFormElement) {
  const { venue, blob, width, height } = item
  if (!venue) throw new Error('place')
  const caption = item.caption.trim().slice(0, 200)
  if (!meId) {
    const body = new FormData()
    body.set('form-name', 'park-photo')
    body.set('park', venue.name)
    body.set('url', 'https://ritualrollers.com' + venue.href)
    body.set('caption', caption)
    body.set('permission', PERMISSION)
    body.set('photo', blob, 'park.jpg')
    for (const name of ['company', 'credit']) body.set(name, (form.elements.namedItem(name) as HTMLInputElement).value)
    const res = await fetch('/__forms.html', { method: 'POST', body })
    if (!res.ok) throw new Error('review')
    return
  }

  const supabase = createClient()
  const path = `${meId}/${crypto.randomUUID()}.jpg`
  const up = await supabase.storage.from('park-photos').upload(path, blob, { contentType: 'image/jpeg', upsert: false })
  if (up.error) throw up.error
  const [, group, key] = venue.href.split('/')
  const { error } = await supabase.from('park_photos').insert({
    rider_id: meId, spot_slug: group === 'spots' ? key : null,
    park_id: group === 'parks' ? key : venue.osm ?? null,
    place_name: venue.name, path, width, height, caption: caption || null,
  })
  if (error) { await supabase.storage.from('park-photos').remove([path]); throw error }
}

const fold = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')

function PlaceChoice({ item, spots, here, choose }: {
  item: Item; spots: PhotoSpot[]; here?: Venue; choose: (venue: Venue) => void
}) {
  const [search, setSearch] = useState('')
  const [change, setChange] = useState(false)
  const words = fold(search.trim()).split(/\s+/)
  const options = search.trim().length >= 2
    ? spots.filter(s => {
        const text = fold(`${s.name} ${s.place} ${s.href}`)
        return words.every(w => text.includes(w))
      }).slice(0, 8)
    : [...(here ? [here] : []), ...item.suggestions.map(m => m.spot).filter(s => s.href !== here?.href)]
  return (
    <div className="mt-2 text-sm">
      {item.venue && <p className="font-bold"><button type="button" onClick={() => window.open(item.venue?.href, '_blank', 'noopener,noreferrer')} className="text-left underline underline-offset-2">{item.venue.name}</button> <span className="font-normal">{item.venue.place}</span>{' '}
        <button type="button" className="prose-link" onClick={() => setChange(!change)}>{change ? 'Done' : 'Change'}</button></p>}
      {(!item.venue || change) && <>
        <input className="field mt-2" value={search} onChange={e => setSearch(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter') e.preventDefault() }}
          aria-label="Find a park or spot" placeholder="Park name or city" />
        <div className="mt-1 max-h-44 overflow-y-auto">
          {options.map(s => <button key={s.href} type="button" onClick={() => { choose(s); setSearch(''); setChange(false) }}
            className="block w-full rounded p-2 text-left hover:bg-concrete">
            <b>{s.name}</b> · {s.place}{s.href === here?.href ? ' (this park)' : ''}</button>)}
          {!options.length && search.trim().length >= 2 && <p className="py-2">No matching parks. Try a different name.</p>}
        </div>
      </>}
    </div>
  )
}

export default function PhotoUpload({ meId, place }: { meId: string | null; place?: Venue }) {
  const router = useRouter()
  const input = useRef<HTMLInputElement>(null)
  const urls = useRef(new Set<string>())
  const run = useRef<symbol | null>(null)
  const [open, setOpen] = useState(!place)
  const [spots, setSpots] = useState<PhotoSpot[]>([])
  const [items, setItems] = useState<Item[]>([])
  const [ok, setOk] = useState(false)
  const [progress, setProgress] = useState('')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const [sent, setSent] = useState('')
  const selected = items.filter(i => i.selected && i.venue)

  useEffect(() => {
    const active = urls.current
    return () => { run.current = null; active.forEach(url => URL.revokeObjectURL(url)) }
  }, [])

  const reset = () => {
    run.current = null
    urls.current.forEach(url => URL.revokeObjectURL(url))
    urls.current.clear()
    setItems([]); setOk(false); setError(''); setProgress(''); setSent('')
  }

  const pick = async (files: File[]) => {
    if (!files.length) return
    reset()
    const id = Symbol()
    run.current = id
    setProgress('Loading the park map…')
    try {
      const { loadSpots, scanPhoto } = await import('@/lib/photo-scan')
      const list = await loadSpots()
      if (run.current !== id) return
      setSpots(list)
      let skipped = 0
      // One full-size bitmap at a time, including when a phone shares a whole album.
      for (const [i, file] of files.entries()) {
        if (run.current !== id) return
        setProgress(`Checking photo ${i + 1} of ${files.length}…`)
        try {
          const scan = await scanPhoto(file, list)
          if (run.current !== id) return
          const first = scan.suggestions[0]
          const venue = first?.confident ? first.spot : !scan.hasGps && files.length === 1 ? place : undefined
          const url = URL.createObjectURL(scan.blob)
          urls.current.add(url)
          const item = { ...scan, url, venue, caption: '', selected: !!venue && files.length === 1 }
          setItems(prev => [...prev, item])
        } catch { skipped++ }
      }
      // Keep every photo available. Strong park matches first, then visual hints, then uncertain locations.
      const rank = (p: Item) => (p.suggestions[0]?.confident ? 4 : 0) + (p.action ? 2 : 0) + (p.suggestions.length ? 1 : 0)
      if (run.current === id) setItems(prev => [...prev].sort((a, b) => rank(b) - rank(a)))
      if (skipped && run.current === id) setError(`Couldn’t read ${skipped} of these photos. Try exporting them as JPEGs.`)
    } catch {
      if (run.current === id) setError('Couldn’t load the park map. Check your connection and try again.')
    } finally { if (run.current === id) setProgress('') }
  }

  function change(item: Item, patch: Partial<Item>) {
    setOk(false)
    setItems(prev => prev.map(p => p.url === item.url ? { ...p, ...patch } : p))
  }

  const save = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (!selected.length || !ok || progress || sending) return
    const form = e.currentTarget
    setSending(true); setError(''); setSent('')
    const done = new Set<string>()
    try {
      for (const item of selected) {
        if (!run.current) break
        setProgress(`Sending ${done.size + 1} of ${selected.length}…`)
        await submitPhoto(item, meId, form)
        done.add(item.url)
        URL.revokeObjectURL(item.url)
        urls.current.delete(item.url)
        setItems(prev => prev.filter(p => p.url !== item.url))
      }
    } catch (err) {
      setError(/10 photos a day/.test(String((err as Error).message)) ? 'You’ve reached the daily limit of 10 photos.' : 'Upload interrupted. Check the remaining photos and try again.')
    } finally {
      if (done.size) {
        setSent(`${done.size} photo${done.size === 1 ? '' : 's'} ${meId ? 'posted' : 'sent for review'}.`)
        if (meId) router.refresh()
      }
      setSending(false); setProgress(''); setOk(false)
    }
  }

  if (!open) return <button type="button" onClick={() => setOpen(true)} className="btn btn-curb"><Camera size={18} aria-hidden />Add a park photo</button>
  const matches = items.filter(p => p.suggestions[0]?.confident).length
  const action = items.filter(p => p.action).length
  return (
    <form onSubmit={save} className="panel p-4 sm:p-5" data-clarity-mask="true">
      <p className="text-[15px] font-bold">{meId ? 'Post photos to the park gallery' : 'Submit park photos for review'}</p>
      <p className="mt-1 text-sm text-muted">We check the selected photos on this device and remove GPS tags before upload. {meId ? 'Your posts are public.' : 'We review submissions before publishing.'}</p>
      <input ref={input} type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif" multiple hidden
        onChange={e => { void pick(Array.from(e.target.files ?? [])); e.target.value = '' }} />
      {!items.length && !progress && <button type="button" onClick={() => input.current?.click()} className="btn btn-curb mt-4"><Camera size={18} aria-hidden />Choose photos</button>}
      <div role="status" className="text-sm font-bold">
        {progress && <p className="mt-3">{progress}</p>}
        {sent && <p className="mt-3">{sent}</p>}
      </div>
      {error && <p role="alert" className="mt-3 text-sm font-semibold">{error}</p>}
      {items.length > 0 && <fieldset disabled={!!progress} className="mt-4 min-w-0">
        <legend className="font-extrabold">{matches} matched to a spot · {action} possible action {action === 1 ? 'shot' : 'shots'}</legend>
        {items.length > 1 && <div className="mt-2 flex flex-wrap gap-2">
          <button type="button" className="chip" disabled={!matches} onClick={() => { setOk(false); setItems(items.map(p => ({ ...p, selected: !!p.suggestions[0]?.confident }))) }}>Select park matches</button>
          {action > 0 && <button type="button" className="chip" onClick={() => setItems([...items].sort((a, b) => Number(!!b.action) - Number(!!a.action)))}>Show action shots first</button>}
          <button type="button" className="chip" onClick={() => { setOk(false); setItems(items.map(p => ({ ...p, selected: false }))) }}>Clear selection</button>
        </div>}
        <div className="mt-3 grid gap-4 sm:grid-cols-2">
          {items.map((item, i) => (
            <div key={item.url} className="min-w-0 rounded-xl border border-concrete-2 p-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={item.url} alt={`Selected photo ${i + 1}`} loading="lazy" className="aspect-[4/3] w-full rounded-lg bg-concrete object-contain" />
              {item.action && <span className="tag mt-2 bg-curb">Possible {item.action === 'bicycle' ? 'bike' : 'skateboard'} ride</span>}
              <p className="mt-2 text-sm text-muted">{!item.venue && item.suggestions.length > 0 && <b>Check the spot · </b>}{item.suggestions[0]?.reason ?? (item.hasGps ? 'No park close to the GPS tag' : 'No GPS tag')}</p>
              <PlaceChoice item={item} spots={spots} here={place} choose={venue => change(item, { venue, selected: true })} />
              {item.venue && <label className="mt-3 flex min-h-9 items-center gap-2 text-sm font-bold"><input type="checkbox" className="size-5" checked={item.selected} onChange={e => change(item, { selected: e.target.checked })} />Include this photo</label>}
              {item.selected && <input className="field mt-2" aria-label={`Caption for photo ${i + 1}`} value={item.caption} placeholder="Caption (optional)" maxLength={200} onChange={e => change(item, { caption: e.target.value })} />}
            </div>
          ))}
        </div>
        {!!selected.length && <div className="mt-5">
          {!meId && <>
            <input name="company" hidden tabIndex={-1} autoComplete="off" />
            <label className="label">Photo credit (optional)<input name="credit" maxLength={40} placeholder="First name or nickname" className="field mt-1.5" /></label>
          </>}
          <label className="mt-4 flex items-start gap-2 text-sm">
            <input type="checkbox" required checked={ok} onChange={e => setOk(e.target.checked)} className="mt-0.5 size-5 shrink-0" />
            <span>{PERMISSION}</span>
          </label>
          <button type="submit" disabled={!ok || sending} className="btn btn-curb mt-4">{meId ? 'Post' : 'Send for review'} ({selected.length})</button>
        </div>}
      </fieldset>}
      {!sending && (place || items.length > 0 || progress) && <button type="button" className="mt-3 block min-h-10 text-sm font-bold text-pool underline"
        onClick={() => { reset(); setOpen(!place) }}>{progress ? 'Stop scan' : place ? 'Close' : 'Start over'}</button>}
    </form>
  )
}

export function RemovePhoto({ id }: { id: string }) {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  return (
    <button type="button" disabled={busy} className="underline underline-offset-2 hover:text-fire"
      onClick={async () => {
        setBusy(true)
        const supabase = createClient()
        const { data } = await supabase.from('park_photos').select('path').eq('id', id).maybeSingle()
        await supabase.from('park_photos').delete().eq('id', id)
        if (data?.path) await supabase.storage.from('park-photos').remove([data.path])
        router.refresh()
      }}>
      delete
    </button>
  )
}
