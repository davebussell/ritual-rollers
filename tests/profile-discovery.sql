-- Run only on a disposable local database with migrations 004, 005, 007 and 008.
begin;
do $test$
declare
  viewer uuid := gen_random_uuid();
  peer uuid := gen_random_uuid();
  other uuid := gen_random_uuid();
  hidden uuid := gen_random_uuid();
begin
  insert into auth.users(id,is_anonymous) values (viewer,false),(peer,false),(other,false),(hidden,false);
  update public.profiles set age_confirmed_at = now(), display_name = 'Test rider',
    disciplines = array['inline'], open_to_ride = true where id in (peer,other,hidden);
  update public.profiles set disciplines = array['bmx'] where id = other;
  update public.profiles set open_to_ride = false where id = hidden;

  set local role anon;
  assert not exists (select 1 from public.profiles where id = peer), 'guests cannot browse';
  reset role;
  perform set_config('request.jwt.claim.sub',viewer::text,true);
  set local role authenticated;
  assert exists (select 1 from public.profiles where id = viewer), 'can load own profile';
  update public.profiles set age_confirmed_at = now(), disciplines = array['inline'] where id = viewer;
  assert not exists (select 1 from public.profiles where id = peer), 'age alone is insufficient';
  update public.profiles set display_name = 'Viewer' where id = viewer;
  assert exists (select 1 from public.profiles where id = peer), 'listed compatible rider';
  assert not exists (select 1 from public.profiles where id in (other,hidden)), 'different activity or unlisted';
  begin
    insert into public.friendships(requester_id,addressee_id) values (viewer,hidden);
    raise exception 'request bypassed directory rules';
  exception when insufficient_privilege then null;
  end;
  insert into public.friendships(requester_id,addressee_id) values (viewer,peer);
  perform set_config('request.jwt.claim.sub',peer::text,true);
  assert exists (select 1 from public.profiles where id = viewer), 'incoming request from an unlisted rider';
  update public.friendships set status = 'accepted' where requester_id = viewer and addressee_id = peer;
  update public.profiles set open_to_ride = false where id = peer;
  perform set_config('request.jwt.claim.sub',viewer::text,true);
  assert exists (select 1 from public.profiles where id = peer), 'friends can read unlisted profiles';
  delete from public.friendships where requester_id = viewer and addressee_id = peer;
  assert not exists (select 1 from public.profiles where id = peer), 'friend access ends immediately';
end
$test$;
rollback;
