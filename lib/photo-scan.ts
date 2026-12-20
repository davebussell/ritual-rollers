import { gps } from 'exifr'
import { matchPhoto, type PhotoSpot, type PhotoMatch } from '@/lib/photo-spots'
import { ridingAction } from '@/lib/riding-action'

export type Venue = Pick<PhotoSpot, 'href' | 'name' | 'place' | 'osm'>
export interface Scan {
  blob: Blob
  width: number
  height: number
  suggestions: PhotoMatch[]
  action: 'skateboard' | 'bicycle' | null
  hasGps: boolean
}

let index: PhotoSpot[] | undefined
export async function loadSpots() {
  if (index) return index
  const res = await fetch('/photo-spots.json', { signal: AbortSignal.timeout(20000) })
  if (!res.ok) throw new Error('places')
  const data = await res.json()
  if (!Array.isArray(data) || !data.length) throw new Error('places')
  index = data as PhotoSpot[]
  return index
}

// Read location before re-encoding. Never retain the original file, filename, or coordinates in a result.
export async function scanPhoto(file: File, spots: PhotoSpot[]): Promise<Scan> {
  const location = await gps(file).catch(() => undefined)
  const suggestions = location ? matchPhoto(spots, location.latitude, location.longitude) : []
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' })
  const scale = Math.min(1, 1600 / Math.max(bmp.width, bmp.height))
  const width = Math.max(1, Math.round(bmp.width * scale)), height = Math.max(1, Math.round(bmp.height * scale))
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  try {
    canvas.getContext('2d')!.drawImage(bmp, 0, 0, width, height)
  } finally {
    bmp.close()
  }
  const action = await ridingAction(canvas).catch(() => null)
  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(b => b ? resolve(b) : reject(new Error('encode')), 'image/jpeg', 0.85))
  canvas.width = canvas.height = 0
  if (blob.type !== 'image/jpeg' || blob.size > 5 * 1024 * 1024) throw new Error('encode')
  return { blob, width, height, suggestions, action, hasGps: !!location }
}
