-- Database functions. Those granted to `authenticated` are safe to call from a
-- browser; all others are for the Edge Functions only.

create function public.ms(t timestamptz) returns bigint
language sql immutable set search_path = '' as $$ select (extract(epoch from t) * 1000)::bigint $$;

create function public.lobby_view(p_game uuid) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', g.id, 'code', g.code, 'status', g.status, 'host_seat', g.host_seat, 'version', g.version,
    'seats', coalesce((
      select jsonb_agg(jsonb_build_object('seat', s.seat, 'nickname', s.nickname, 'colour', s.colour, 'ready', s.ready, 'is_bot', s.is_bot,
        'seen_ago', case when s.is_bot then 0 else floor(extract(epoch from clock_timestamp() - s.last_seen))::int end) order by s.seat)
      from public.seats s where s.game_id = g.id), '[]'::jsonb))
  from public.games g where g.id = p_game;
$$;

create function public.my_seat(p_game uuid) returns smallint
language sql stable security definer set search_path = '' as $$
  select s.seat from public.seats s where s.game_id = p_game and s.user_id = (select auth.uid());
$$;

-- Everything a browser needs to draw a game. SECURITY INVOKER on purpose: it
-- runs as the player, so Row Level Security decides what comes back.
create function public.get_snapshot(p_game uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select public.lobby_view(p_game) || jsonb_build_object(
    'me', public.my_seat(p_game),
    'pub', (select t.state from public.game_public t where t.game_id = p_game),
    'priv', (select h.state from public.game_private h where h.game_id = p_game),
    'log', coalesce((select jsonb_agg(e.ev order by e.version, e.ord) from (
      select a.version, x.ev, x.ord from (select version, events from public.game_actions where game_id = p_game order by version desc limit 70) a,
        lateral jsonb_array_elements(a.events) with ordinality as x(ev, ord)) e), '[]'::jsonb),
    'deadline_ms', (select public.ms(g.deadline) from public.games g where g.id = p_game),
    'now_ms', public.ms(clock_timestamp()));
$$;

-- ------------------------------------------------------------------ messages
create function public.tell_lobby(p_game uuid) returns void
language sql security definer set search_path = '' as $$
  select realtime.send(public.lobby_view(p_game), 'lobby', 'game:' || p_game::text, true);
$$;

-- Fixed-window limiter. Returns false once the limit is passed.
create function public.allow(p_bucket text, p_limit integer, p_seconds integer) returns boolean
language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  insert into public.rate_limits as r (bucket) values (p_bucket)
  on conflict (bucket) do update set
    hits = case when r.window_start < now() - make_interval(secs => p_seconds) then 1 else r.hits + 1 end,
    window_start = case when r.window_start < now() - make_interval(secs => p_seconds) then now() else r.window_start end
  returning hits into n;
  return n <= p_limit;
end $$;

-- Hands the host role to the next person when the host has left or been silent for a minute.
create function public.settle_host(p_game uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare cur smallint; nxt smallint;
begin
  select host_seat into cur from public.games where id = p_game;
  if exists (select 1 from public.seats where game_id = p_game and seat = cur and not is_bot and last_seen > now() - interval '60 seconds') then return false; end if;
  select seat into nxt from public.seats where game_id = p_game and not is_bot
    order by (last_seen > now() - interval '60 seconds') desc, (seat > coalesce(cur, -1)) desc, seat limit 1;
  if nxt is null or nxt is not distinct from cur then return false; end if;
  update public.games set host_seat = nxt where id = p_game;
  return true;
end $$;

-- ------------------------------------------------------------------ called by browsers
create function public.heartbeat(p_game uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare mine smallint;
begin
  update public.seats set last_seen = clock_timestamp() where game_id = p_game and user_id = (select auth.uid()) returning seat into mine;
  if mine is null then return jsonb_build_object('me', null, 'seats', '[]'::jsonb); end if;
  if public.settle_host(p_game) then perform public.tell_lobby(p_game); end if;
  return (select jsonb_build_object('status', v->'status', 'host_seat', v->'host_seat', 'version', v->'version', 'me', mine,
    'seats', (select jsonb_agg(jsonb_build_object('seat', s->'seat', 'seen_ago', s->'seen_ago')) from jsonb_array_elements(v->'seats') s))
    from public.lobby_view(p_game) v);
end $$;

create function public.send_emote(p_game uuid, p_emote text) returns void
language plpgsql security definer set search_path = '' as $$
declare mine smallint := public.my_seat(p_game);
begin
  if mine is null or p_emote not in ('hail', 'nice', 'ouch', 'hurry', 'deal', 'thanks') then return; end if;
  if not public.allow('emote:' || (select auth.uid())::text, 6, 10) then return; end if;
  perform realtime.send(jsonb_build_object('seat', mine, 'emote', p_emote), 'emote', 'game:' || p_game::text, true);
end $$;

-- ------------------------------------------------------------------ lobby, called by the Edge Functions
-- These return {"error": code} instead of raising, so that rate-limit counts are kept.
create function public.free_colour(p_game uuid) returns smallint
language sql stable set search_path = '' as $$
  select c::smallint from generate_series(0, 5) c where not exists (select 1 from public.seats s where s.game_id = p_game and s.colour = c) order by c limit 1;
$$;

create function public.lobby_create(p_user uuid, p_ip text, p_nickname text, p_code text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare g uuid;
begin
  if not public.allow('create:' || p_user::text, 6, 600) or not public.allow('create-ip:' || p_ip, 30, 600) then return '{"error":"slow"}'; end if;
  delete from public.games where updated_at < now() - interval '7 days';
  delete from public.rate_limits where window_start < now() - interval '1 day';
  insert into public.games (code, host_seat) values (p_code, 0) on conflict (code) do nothing returning id into g;
  if g is null then return '{"error":"code"}'; end if;
  insert into public.seats (game_id, seat, user_id, nickname, colour) values (g, 0, p_user, p_nickname, 0);
  return jsonb_build_object('game', g);
end $$;

create function public.lobby_join(p_user uuid, p_ip text, p_nickname text, p_code text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare g public.games; n integer;
begin
  if not public.allow('join:' || p_user::text, 10, 60) or not public.allow('join-ip:' || p_ip, 40, 60) then return '{"error":"slow"}'; end if;
  select * into g from public.games where code = p_code for update;
  if g.id is null then return '{"error":"unknown"}'; end if;
  if exists (select 1 from public.seats where game_id = g.id and user_id = p_user) then
    update public.seats set last_seen = now() where game_id = g.id and user_id = p_user;
    return jsonb_build_object('game', g.id);
  end if;
  if g.status <> 'lobby' then return '{"error":"started"}'; end if;
  select count(*) into n from public.seats where game_id = g.id;
  if n >= 6 then return '{"error":"full"}'; end if;
  insert into public.seats (game_id, seat, user_id, nickname, colour) values (g.id, n, p_user, p_nickname, public.free_colour(g.id));
  update public.games set updated_at = now() where id = g.id;
  perform public.tell_lobby(g.id);
  return jsonb_build_object('game', g.id);
end $$;

-- Closes gaps, so seat numbers always run 0..n-1. Row order is preserved.
create function public.close_ranks(p_game uuid, p_gone smallint) returns void
language plpgsql security definer set search_path = '' as $$
declare s smallint;
begin
  for s in select seat from public.seats where game_id = p_game and seat > p_gone order by seat loop
    update public.seats set seat = s - 1 where game_id = p_game and seat = s;
  end loop;
  update public.games set host_seat = case when host_seat = p_gone then null when host_seat > p_gone then host_seat - 1 else host_seat end, updated_at = now() where id = p_game;
end $$;

create function public.lobby_edit(p_user uuid, p_game uuid, p_op text, p_arg integer, p_name text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare g public.games; mine public.seats; other public.seats; n integer;
begin
  select * into g from public.games where id = p_game for update;
  select * into mine from public.seats where game_id = p_game and user_id = p_user;
  if g.id is null or mine.seat is null then return '{"error":"gone"}'; end if;

  if p_op = 'leave' then
    if g.status = 'lobby' then
      delete from public.seats where game_id = p_game and seat = mine.seat;
      perform public.close_ranks(p_game, mine.seat);
    else
      -- Mid-game a bot takes the seat for good.
      update public.seats set user_id = null, is_bot = true, ready = true where game_id = p_game and seat = mine.seat;
      update public.game_private set user_id = null where game_id = p_game and seat = mine.seat;
    end if;
    if not exists (select 1 from public.seats where game_id = p_game and not is_bot) then
      delete from public.games where id = p_game;
      return '{"ok":true}';
    end if;
    perform public.settle_host(p_game);
  elsif p_op = 'rematch' then
    if g.status <> 'over' then return '{"error":"busy"}'; end if;
    delete from public.game_public where game_id = p_game;
    delete from public.game_private where game_id = p_game;
    delete from public.game_secret where game_id = p_game;
    delete from public.game_actions where game_id = p_game;
    update public.seats set ready = is_bot where game_id = p_game;
    update public.games set status = 'lobby', deadline = null, version = version + 1, updated_at = now() where id = p_game;
  elsif g.status <> 'lobby' then
    return '{"error":"started"}';
  elsif p_op = 'ready' then
    update public.seats set ready = (p_arg = 1), last_seen = now() where game_id = p_game and seat = mine.seat;
  elsif p_op = 'colour' then
    if p_arg not between 0 and 5 or exists (select 1 from public.seats where game_id = p_game and colour = p_arg and seat <> mine.seat) then return '{"error":"colour"}'; end if;
    update public.seats set colour = p_arg where game_id = p_game and seat = mine.seat;
  elsif g.host_seat is distinct from mine.seat then
    return '{"error":"host"}';
  elsif p_op = 'bot' then
    select count(*) into n from public.seats where game_id = p_game;
    if n >= 6 then return '{"error":"full"}'; end if;
    insert into public.seats (game_id, seat, nickname, colour, is_bot, ready) values (p_game, n, p_name, public.free_colour(p_game), true, true);
  elsif p_op = 'kick' then
    select * into other from public.seats where game_id = p_game and seat = p_arg;
    if other.seat is null or other.seat = mine.seat then return '{"error":"seat"}'; end if;
    delete from public.seats where game_id = p_game and seat = other.seat;
    perform public.close_ranks(p_game, other.seat);
  else
    return '{"error":"op"}';
  end if;
  update public.games set updated_at = now() where id = p_game;
  perform public.tell_lobby(p_game);
  return '{"ok":true}';
end $$;

-- Deals a new game. p_seats is the number of players the Edge Function saw.
create function public.start_game(p_user uuid, p_game uuid, p_seats integer, p_map text, p_public jsonb, p_privates jsonb, p_deck jsonb, p_events jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare g public.games; v integer;
begin
  select * into g from public.games where id = p_game for update;
  if g.id is null then return '{"error":"gone"}'; end if;
  if g.status <> 'lobby' then return '{"error":"started"}'; end if;
  if not exists (select 1 from public.seats where game_id = p_game and user_id = p_user and seat = g.host_seat) then return '{"error":"host"}'; end if;
  if (select count(*) from public.seats where game_id = p_game) <> p_seats then return '{"error":"conflict"}'; end if;
  v := g.version + 1;
  insert into public.game_public values (p_game, v, p_public);
  insert into public.game_private select p_game, s.seat, s.user_id, p_privates->(s.seat::int) from public.seats s where s.game_id = p_game;
  insert into public.game_secret values (p_game, p_deck);
  insert into public.game_actions (game_id, version, idem_key, seat, events) values (p_game, v, 'start:' || v, -1, p_events);
  update public.games set status = 'playing', map_id = p_map, version = v, deadline = null, updated_at = now() where id = p_game;
  perform public.tell_lobby(p_game);
  return jsonb_build_object('version', v);
end $$;

-- ------------------------------------------------------------------ playing, called by the Edge Functions
create function public.load_game(p_game uuid, p_user uuid, p_key text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select public.lobby_view(p_game) || jsonb_build_object(
    'me', (select seat from public.seats where game_id = p_game and user_id = p_user),
    'used', exists (select 1 from public.game_actions where game_id = p_game and idem_key = p_key),
    'deadline_ms', public.ms(g.deadline), 'now_ms', public.ms(clock_timestamp()),
    'pub', (select state from public.game_public where game_id = p_game),
    'privs', (select jsonb_agg(state order by seat) from public.game_private where game_id = p_game),
    'deck', (select deck from public.game_secret where game_id = p_game))
  from public.games g where g.id = p_game;
$$;

-- One step, one transaction. The row lock puts racing commits in line, the
-- version check lets only the first through, and the key makes retries harmless.
create function public.commit_step(
  p_game uuid, p_base integer, p_key text, p_seat integer, p_public jsonb, p_privates jsonb, p_deck jsonb,
  p_events jsonb, p_reveals jsonb, p_deadline text, p_seconds integer
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare g public.games; v integer; d timestamptz; stamp bigint; s record;
begin
  select * into g from public.games where id = p_game for update;
  if g.id is null then return '{"result":"gone"}'; end if;
  if exists (select 1 from public.game_actions where game_id = p_game and idem_key = p_key) then
    return jsonb_build_object('result', 'duplicate', 'version', g.version);
  end if;
  if g.status <> 'playing' or g.version <> p_base then return jsonb_build_object('result', 'conflict', 'version', g.version); end if;
  v := g.version + 1;
  d := case p_deadline when 'keep' then g.deadline when 'set' then clock_timestamp() + make_interval(secs => p_seconds) end;
  update public.game_public set version = v, state = p_public where game_id = p_game;
  update public.game_private h set state = p_privates->(h.seat::int) where h.game_id = p_game;
  update public.game_secret set deck = p_deck where game_id = p_game;
  insert into public.game_actions (game_id, version, idem_key, seat, events) values (p_game, v, p_key, p_seat, p_events);
  update public.games set version = v, deadline = d, updated_at = now(),
    status = case when p_public->'phase'->>'k' = 'over' then 'over' else status end where id = p_game;

  stamp := public.ms(clock_timestamp());
  perform realtime.send(jsonb_build_object('version', v, 'pub', p_public, 'events', p_events, 'deadline_ms', public.ms(d), 'now_ms', stamp), 'step', 'game:' || p_game::text, true);
  for s in select seat, user_id from public.seats where game_id = p_game and user_id is not null loop
    perform realtime.send(jsonb_build_object('version', v, 'priv', p_privates->(s.seat::int), 'reveals', p_reveals->(s.seat::int)), 'step', 'player:' || p_game::text || ':' || s.user_id::text, true);
  end loop;
  return jsonb_build_object('result', 'ok', 'version', v, 'deadline_ms', public.ms(d), 'now_ms', stamp);
end $$;

-- ------------------------------------------------------------------ who may call what
-- Postgres lets everyone run new functions and Supabase grants the API roles too, so take it all back first.
revoke execute on function
  public.is_member(uuid), public.can_hear(text), public.ms(timestamptz), public.lobby_view(uuid), public.my_seat(uuid), public.get_snapshot(uuid), public.tell_lobby(uuid),
  public.allow(text, integer, integer), public.settle_host(uuid), public.heartbeat(uuid), public.send_emote(uuid, text), public.free_colour(uuid),
  public.lobby_create(uuid, text, text, text), public.lobby_join(uuid, text, text, text), public.close_ranks(uuid, smallint),
  public.lobby_edit(uuid, uuid, text, integer, text), public.start_game(uuid, uuid, integer, text, jsonb, jsonb, jsonb, jsonb),
  public.load_game(uuid, uuid, text), public.commit_step(uuid, integer, text, integer, jsonb, jsonb, jsonb, jsonb, jsonb, text, integer)
from public, anon, authenticated;
grant execute on function public.is_member(uuid), public.can_hear(text), public.ms(timestamptz), public.lobby_view(uuid), public.my_seat(uuid), public.get_snapshot(uuid),
  public.heartbeat(uuid), public.send_emote(uuid, text) to authenticated;
grant execute on function
  public.ms(timestamptz), public.lobby_view(uuid), public.lobby_create(uuid, text, text, text), public.lobby_join(uuid, text, text, text),
  public.lobby_edit(uuid, uuid, text, integer, text), public.start_game(uuid, uuid, integer, text, jsonb, jsonb, jsonb, jsonb),
  public.load_game(uuid, uuid, text), public.commit_step(uuid, integer, text, integer, jsonb, jsonb, jsonb, jsonb, jsonb, text, integer) to service_role;
