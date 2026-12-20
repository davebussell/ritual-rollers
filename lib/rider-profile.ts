import { DISCIPLINES } from '@/lib/sports'
import type { Profile } from '@/lib/types'

// Use the same required fields as the profile form. A new account already has a username.
export function hasRiderProfile(p: Partial<Profile> | null | undefined): boolean {
  return !!(p?.age_confirmed_at && p.display_name?.trim() && /^[a-z0-9_.]{3,24}$/.test(p.username ?? '')
    && DISCIPLINES.some(d => p.disciplines?.includes(d.id)))
}

// A wheel or spot may narrow the rider's choices, never expand them.
export function riderActivities(p: Partial<Profile> | null | undefined, allowed?: string[]): string[] {
  if (!hasRiderProfile(p)) return []
  return DISCIPLINES.map(d => d.id).filter(id => p?.disciplines?.includes(id) && (!allowed || allowed.includes(id)))
}

export function matchesRider(p: Partial<Profile>, activities: string[]): boolean {
  return !!p.open_to_ride && riderActivities(p, activities).length > 0
}
