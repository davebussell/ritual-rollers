-- Run only against a disposable local Supabase database with 004 and 007 applied.
-- Real profile triggers, simulated auth claims. No changes survive this transaction.
begin;
do $test$
declare
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  c uuid := gen_random_uuid();
  near_park text := '/parks/w123';
  far_park text := '/spots/test-park';
  area text[] := array[near_park,far_park];
  v jsonb;
  candidate uuid;
  invitation uuid;
begin
  assert not has_function_privilege('anon', 'public.wheel_match(text,text,text[],boolean,uuid)', 'EXECUTE');
  assert not has_schema_privilege('authenticated', 'wheel', 'USAGE');
  insert into auth.users(id,is_anonymous) values (a,false),(b,false),(c,true);
  perform set_config('request.jwt.claim.sub',a::text,true);
  assert public.wheel_match()->>'state' = 'profile';
  update public.profiles set display_name = 'Test rider', open_to_ride = true, age_confirmed_at = now(),
    disciplines = array['inline','invalid'] where id in (a,b,c);
  perform set_config('request.jwt.claim.sub',c::text,true);
  assert public.wheel_match()->>'state' = 'profile', 'anonymous';
  update auth.users set is_anonymous = false where id = c;

  set local role authenticated;
  begin
    perform public.wheel_match('start', near_park, area, false);
    raise exception '16+ profile alone must not qualify';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.wheel_match('start','/../../other',array['/../../other'],true);
    raise exception 'bad park path';
  exception when invalid_parameter_value then null;
  end;
  v := public.wheel_match('start',near_park,area,true);
  assert v->>'state' = 'looking' and not v ? 'candidate', 'never suggest yourself';
  perform set_config('request.jwt.claim.sub',b::text,true);
  v := public.wheel_match('start',far_park,array[far_park],true);
  assert not v ? 'candidate', 'must overlap areas';
  v := public.wheel_match('start',far_park,area,true);
  assert v#>'{candidate,shared}' = '["inline"]'::jsonb, 'only valid shared disciplines';
  perform set_config('request.jwt.claim.sub',a::text,true);
  v := public.wheel_match('start',near_park,area,true);
  assert v#>>'{candidate,park}' = near_park, 'closest first';
  assert not (v->'candidate') ?| array['username','display_name','rider','id'], 'private candidate';
  candidate := (v#>>'{candidate,token}')::uuid;
  v := public.wheel_match('invite',null,array[far_park,near_park],false,candidate);
  assert v->>'state' = 'looking' and v#>>'{candidate,park}' = far_park, 'recheck nearest';
  v := public.wheel_match('invite',null,area,false,candidate);
  invitation := (v->>'token')::uuid;
  assert v->>'state' = 'outgoing' and not v ? 'username';
  assert public.wheel_match('accept',p_token => invitation)->>'state' = 'outgoing', 'cannot self-accept';
  perform set_config('request.jwt.claim.sub',b::text,true);
  v := public.wheel_match('accept',p_near => area,p_token => invitation);
  assert v->>'state' = 'looking' and not v ? 'candidate', 'third party cannot join or browse busy riders';
  perform set_config('request.jwt.claim.sub',c::text,true);
  v := public.wheel_match('accept',p_token => candidate);
  assert v->>'state' = 'incoming' and not v ? 'display_name', 'wrong token';
  v := public.wheel_match('accept',p_token => invitation);
  assert v->>'state' = 'matched' and v ? 'username' and v->>'meeting' = near_park;
  perform set_config('request.jwt.claim.sub',a::text,true);
  assert public.wheel_match()->>'state' = 'matched';
  reset role;

  update public.profiles set open_to_ride = false where id = c;
  assert public.wheel_match()->>'state' = 'looking', 'immediate withdrawal';
  perform set_config('request.jwt.claim.sub',c::text,true);
  assert public.wheel_match()->>'state' = 'profile';
  update public.profiles set open_to_ride = true where id = c;
  assert public.wheel_match()->>'state' = 'idle', 'no revival';
  update public.profiles set disciplines = array['skateboard','invalid'] where id = c;
  v := public.wheel_match('start',near_park,area,true);
  assert not v ? 'candidate', 'shared arbitrary labels do not qualify';
  perform set_config('request.jwt.claim.sub',a::text,true);
  v := public.wheel_match(p_near => area);
  candidate := (v#>>'{candidate,token}')::uuid;
  assert v#>>'{candidate,park}' = far_park;
  v := public.wheel_match('invite',p_near => area,p_token => candidate);
  invitation := (v->>'token')::uuid;
  assert v->>'meeting' = far_park;
  perform set_config('request.jwt.claim.sub',b::text,true);
  v := public.wheel_match('decline',p_near => area,p_token => invitation);
  assert v->>'state' = 'looking' and not v ? 'candidate', 'no immediate repeat';
  assert public.wheel_match('stop')->>'state' = 'idle';
  assert public.wheel_match('accept',p_token => invitation)->>'state' = 'idle';
  update public.profiles set disciplines = array['inline'] where id = c;
  perform public.wheel_match('start',far_park,area,true);
  perform set_config('request.jwt.claim.sub',c::text,true);
  v := public.wheel_match('start',near_park,area,true);
  candidate := (v#>>'{candidate,token}')::uuid;
  v := public.wheel_match('invite',p_near => area,p_token => candidate);
  invitation := (v->>'token')::uuid;
  assert v->>'state' = 'outgoing' and v->>'meeting' = far_park;
  update wheel.invites set sent = now() - interval '6 minutes' where token = invitation;
  perform set_config('request.jwt.claim.sub',b::text,true);
  assert public.wheel_match('accept',p_token => invitation)->>'state' = 'looking', 'late acceptance';
  update wheel.invites set sent = now() - interval '2 hours';
  v := public.wheel_match(p_near => area);
  candidate := (v#>>'{candidate,token}')::uuid;
  v := public.wheel_match('invite',p_near => area,p_token => candidate);
  invitation := (v->>'token')::uuid;
  assert v->>'state' = 'outgoing';
  assert public.wheel_match('cancel',p_token => invitation)->>'state' = 'looking', 'cancel';
  insert into wheel.invites (sender,recipient,sender_session,recipient_session,closed)
    select b, (select recipient from wheel.invites where token = invitation),
      gen_random_uuid(), gen_random_uuid(), true from generate_series(1,9);
  v := public.wheel_match(p_near => area);
  candidate := (v#>>'{candidate,token}')::uuid;
  assert public.wheel_match('invite',p_near => area,p_token => candidate)->>'state' = 'limited';
  update wheel.availability set expires = now() where rider = a;
  perform set_config('request.jwt.claim.sub',a::text,true);
  assert public.wheel_match()->>'state' = 'idle', 'expired';
end;
$test$;
rollback;
