-- Run after 004. The separate one-hour opt-in never changes friends, plans or a public profile.
-- Only public park paths cross the wire. Keep the acceptable area unordered, never the distance ranking.
begin;
create schema if not exists wheel;
revoke all on schema wheel from public, anon, authenticated;

create table if not exists wheel.availability (
  rider uuid primary key references public.profiles(id) on delete cascade,
  token uuid unique not null default gen_random_uuid(),
  park text not null,
  area text[] not null,
  expires timestamptz not null default now() + interval '1 hour'
);
create table if not exists wheel.invites (
  token uuid primary key default gen_random_uuid(),
  sender uuid not null references public.profiles(id) on delete cascade,
  recipient uuid not null references public.profiles(id) on delete cascade,
  sender_session uuid not null,
  recipient_session uuid not null,
  sent timestamptz not null default now(),
  accepted boolean not null default false,
  closed boolean not null default false,
  check (sender <> recipient)
);
alter table wheel.availability enable row level security;
alter table wheel.invites enable row level security;

-- A real, submitted, discoverable profile. Recheck both people even after acceptance.
create or replace view wheel.riders as
select p.id, p.username, p.display_name, d.rides
from public.profiles p join auth.users u on u.id = p.id
cross join lateral (select array(
  select unnest(p.disciplines) intersect
  select unnest(array['skateboard','roller','inline','scooter','bmx','mtb'])
) as rides) d
where not coalesce(u.is_anonymous, false) and p.age_confirmed_at is not null
  and p.open_to_ride and p.display_name ~ '[^[:space:]]'
  and p.username ~ '^[a-z0-9_.]{3,24}$' and cardinality(d.rides) > 0;

-- Opting back in later must never revive old invites or reveal a new profile to an old match.
create or replace function wheel.withdraw() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.disciplines is distinct from old.disciplines
    or not exists (select 1 from wheel.riders where id = new.id) then
    delete from wheel.availability where rider = new.id;
  end if;
  return new;
end;
$$;
drop trigger if exists wheel_withdraw on public.profiles;
create trigger wheel_withdraw after update of open_to_ride, age_confirmed_at, display_name, username, disciplines
  on public.profiles for each row execute function wheel.withdraw();

create or replace view wheel.active as
select a.*, r.username, r.display_name, r.rides from wheel.availability a
join wheel.riders r on r.id = a.rider where a.expires > now();

-- Both session tokens must still match. Stopping or restarting breaks the link immediately.
create or replace view wheel.live as
select i.*, b.park as meeting, least(a.expires, b.expires) as expires
from wheel.invites i
join wheel.active a on a.token = i.sender_session and a.rider = i.sender
join wheel.active b on b.token = i.recipient_session and b.rider = i.recipient
where not i.closed and (i.accepted or i.sent > now() - interval '5 minutes')
  and a.rides && b.rides;

create or replace function public.wheel_match(
  p_action text default 'status', p_park text default null, p_near text[] default '{}',
  p_adult boolean default false, p_token uuid default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  who uuid := auth.uid();
  me wheel.active%rowtype;
  peer wheel.active%rowtype;
  link wheel.live%rowtype;
  result jsonb;
  paths constant text := '^/(parks/[nwr][0-9]{1,20}|spots/[a-z0-9-]{1,160})$';
begin
  if who is null or not public.is_rider() then return '{"state":"profile"}'; end if;
  if p_action is null or p_action not in ('status','start','stop','invite','accept','decline','cancel')
    or coalesce(array_ndims(p_near),1) > 1 or cardinality(p_near) > 256 then
    raise exception 'Invalid wheel request.' using errcode = '22023';
  end if;

  -- Serialize short mutations so simultaneous invites cannot double-book a rider.
  if p_action <> 'status' then
    perform pg_advisory_xact_lock(771022, 7);
    delete from wheel.availability where expires <= now();
    -- Retain pair IDs without locations for an hour to prevent repeat invitations.
    delete from wheel.invites where sent <= now() - interval '1 hour';
  end if;
  if p_action = 'stop' then
    delete from wheel.availability where rider = who;
    return '{"state":"idle"}';
  end if;
  -- Avoid creating a fresh session in the middle of a profile opt-out.
  if p_action = 'start' then
    perform 1 from public.profiles where id = who for share;
  end if;
  if not exists (select 1 from wheel.riders where id = who) then return '{"state":"profile"}'; end if;

  if p_action = 'start' then
    -- Explicit adult self-confirmation on each start. The profile's 16+ flag is insufficient.
    if p_adult is not true or p_park is null or p_park !~ paths or (p_park = any(p_near)) is not true
      or exists (select 1 from unnest(p_near) k where k is null or k !~ paths) then
      raise exception 'Confirm you are 18 or older and choose a park.' using errcode = '22023';
    end if;
    delete from wheel.availability where rider = who;
    insert into wheel.availability (rider, park, area)
    values (who, p_park, array(select distinct k from unnest(p_near) k order by k));
  end if;

  select * into me from wheel.active where rider = who;
  if not found then return '{"state":"idle"}'; end if;
  result := jsonb_build_object('state','looking','park',me.park,'expires',me.expires);

  -- Only the recipient can accept. A stale or third-party token simply returns the current state.
  if p_action in ('accept','decline','cancel') then
    update wheel.invites i set accepted = (p_action = 'accept'), closed = (p_action <> 'accept')
    from wheel.live l where i.token = l.token and l.token = p_token and (
      (who = l.recipient and not l.accepted and p_action in ('accept','decline'))
      or (p_action = 'cancel' and (who = l.sender or (who = l.recipient and l.accepted)))
    );
  end if;

  if not exists (select 1 from wheel.live where who in (sender,recipient)) then
    -- The ranking comes from this request. Both people must have opted into the area.
    select a.* into peer from wheel.active a
    where a.rider <> who and a.rides && me.rides
      and a.park = any(p_near) and a.park = any(me.area) and me.park = any(a.area)
      and not exists (select 1 from wheel.live where a.rider in (sender,recipient))
      and not exists (select 1 from wheel.invites where sent > now() - interval '1 hour'
        and who in (sender,recipient) and a.rider in (sender,recipient))
    order by array_position(p_near, a.park), a.expires, a.token limit 1;
    if not found then return result; end if;
    if p_action = 'invite' and p_token = peer.token then
      if (select count(*) from wheel.invites where sender = who) >= 10 then
        return '{"state":"limited"}';
      end if;
      insert into wheel.invites (sender, recipient, sender_session, recipient_session)
      values (who, peer.rider, me.token, peer.token);
    else
      return result || jsonb_build_object('candidate', jsonb_build_object(
        'park',peer.park, 'token',peer.token,
        'shared',array(select unnest(me.rides) intersect select unnest(peer.rides))));
    end if;
  end if;

  select * into link from wheel.live where who in (sender, recipient);
  if not found then return result; end if;
  select * into peer from wheel.active where token =
    case when who = link.sender then link.recipient_session else link.sender_session end;
  if not found then return result; end if;
  result := result || jsonb_build_object(
    'state',case when link.accepted then 'matched' when who = link.sender then 'outgoing' else 'incoming' end,
    'token',link.token,'meeting',link.meeting,'other_park',peer.park,'expires',link.expires,
    'shared',array(select unnest(me.rides) intersect select unnest(peer.rides)));
  if link.accepted then
    result := result || jsonb_build_object('username',peer.username,'display_name',peer.display_name);
  end if;
  return result;
end;
$$;
revoke all on function public.wheel_match(text,text,text[],boolean,uuid) from public, anon;
grant execute on function public.wheel_match(text,text,text[],boolean,uuid) to authenticated;
commit;
