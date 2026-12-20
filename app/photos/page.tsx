import type { Metadata } from 'next'
import PhotoUpload from '@/components/PhotoUpload'
import { getMe } from '@/lib/me'
import { createClient } from '@/lib/supabase/server'

export const metadata: Metadata = {
  title: 'Find your riding photos',
  description: 'Match photos on your device with skateparks, BMX tracks, bike parks and riding spots in Canada, the US and Mexico.',
  alternates: { canonical: '/photos' },
}

export default async function PhotoFinder() {
  const me = await getMe()
  let poster: string | null = null
  if (me?.isRider) {
    const client = await createClient()
    const { error } = await client.from('park_photos').select('id').limit(1)
    if (!error) poster = me.id
  }
  return (
    <div className="mx-auto max-w-3xl px-4 pt-10 sm:px-6">
      <h1 className="h-display text-[32px] sm:text-[46px]">Find your riding photos</h1>
      <p className="mt-4 max-w-xl text-[17px] leading-relaxed">Choose a few pictures or a whole ride. We’ll check their location tags against park boundaries, trails and map pins. We also look for riders with boards or bikes.</p>
      <div className="mt-6"><PhotoUpload key={poster ?? 'guest'} meId={poster} /></div>
      <p className="mt-5 text-sm text-muted">Only the photos you pick are checked, on this device. You decide what to share. A park match means the photo was taken nearby. You can change any suggestion.</p>
    </div>
  )
}
