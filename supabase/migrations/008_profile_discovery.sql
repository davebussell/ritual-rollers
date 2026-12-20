-- Run after 004, 005 and 007. Keep the original policies and narrow them for discovery.
-- An owner must always be able to load and finish their own profile.
begin;

-- Use a private, fixed-path function to avoid querying profiles recursively under its own policy.
-- Only the other rider needs to be listed. A viewer may choose to stay off the directory.
create or replace function wheel.can_view_profile(target uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_rider() and exists (
    select 1 from public.profiles me
    where me.id = auth.uid() and me.display_name ~ '[^[:space:]]'
      and me.username ~ '^[a-z0-9_.]{3,24}$'
      and me.disciplines && array['skateboard','roller','inline','scooter','bmx','mtb']
      and (
        exists (select 1 from wheel.riders r where r.id = target and me.disciplines && r.rides)
        or exists (
          select 1 from public.friendships f
          where (f.requester_id = me.id and f.addressee_id = target)
             or (f.addressee_id = me.id and f.requester_id = target)
        )
      )
  );
$$;
revoke all on function wheel.can_view_profile(uuid) from public;
grant execute on function wheel.can_view_profile(uuid) to anon, authenticated;

-- Unavailable photo credits become null through the existing left join. Photos stay public.
drop policy if exists "profiles_discovery" on public.profiles;
create policy "profiles_discovery" on public.profiles as restrictive for select
  using (id = (select auth.uid()) or wheel.can_view_profile(id));

-- A request may only be sent to a profile the sender can already see.
drop policy if exists "friendships_visible_rider" on public.friendships;
create policy "friendships_visible_rider" on public.friendships as restrictive for insert
  with check (wheel.can_view_profile(addressee_id));

commit;
