// Rider discovery is limited to submitted profiles and real, listed riders with a shared activity.
// City-level only: a rider's home city and home spots, never where they live.

import { createClient } from '@/lib/supabase/server'
import type { Profile, RiderCard } from '@/lib/types'
import { getMe } from '@/lib/me'
import { friendStateWith } from '@/lib/friends'
import { hasRiderProfile, matchesRider, riderActivities } from '@/lib/rider-profile'

const COLUMNS = 'username, display_name, avatar_url, bio, disciplines, level, home_city, home_spots, open_to_ride, age_confirmed_at'

function toCard(p: Partial<Profile>): RiderCard {
  return {
    username: p.username ?? 'rider', display_name: p.display_name ?? null, avatar_url: p.avatar_url ?? null, bio: p.bio ?? null,
    disciplines: p.disciplines ?? [], level: p.level ?? null, home_city: p.home_city ?? null, home_spots: p.home_spots ?? [],
  }
}

type RiderFilter = { city?: string; spot?: string; discipline?: string; disciplines?: string[] }

// null means the viewer needs a profile. An empty array means no matches.
export async function ridersFor(filter: RiderFilter, max: number): Promise<RiderCard[] | null> {
  const me = await getMe()
  if (!me || !hasRiderProfile(me.profile)) return null
  const activities = riderActivities(me.profile, filter.disciplines).filter(id => !filter.discipline || id === filter.discipline)
  if (!activities.length) return []
  try {
    const supabase = await createClient()
    let q = supabase.from('profiles').select(COLUMNS).neq('id', me.id)
      .eq('open_to_ride', true).not('age_confirmed_at', 'is', null)
      .overlaps('disciplines', activities).limit(max)
    if (filter.city) q = q.eq('home_city', filter.city)
    if (filter.spot) q = q.contains('home_spots', [filter.spot])
    const { data, error } = await q
    if (error || !data) return []
    return (data as Partial<Profile>[]).filter(p => matchesRider(p, activities)).map(toCard)
  } catch {
    return []
  }
}

// Owners, friends and pending requests keep access even if someone stops listing their profile.
export async function riderByUsername(username: string) {
  const me = await getMe()
  if (!me || !hasRiderProfile(me.profile)) return null
  try {
    const supabase = await createClient()
    const { data } = await supabase.from('profiles').select(COLUMNS).eq('username', username).maybeSingle()
    if (!data) return null
    const friend = await friendStateWith(me.id, username)
    if ((friend.state === 'none' || friend.state === 'closed') && !matchesRider(data, riderActivities(me.profile))) return null
    return { rider: { ...toCard(data), open_to_ride: !!data.open_to_ride }, friend }
  } catch {
    return null
  }
}
