-- Skerrylight: tables and Row Level Security.
-- Browsers may read what the policies below allow. They can write nothing:
-- every change goes through the Edge Functions, which use the secret key.

create table public.games (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[A-Z0-9]{6}$'),
  status text not null default 'lobby' check (status in ('lobby', 'playing', 'over')),
  host_seat smallint,
  map_id text,
  -- Counts committed steps. Never goes down, not even for a rematch.
  version integer not null default 0,
  -- End of the building window, or of a bot's patience with a trade offer.
  deadline timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.seats (
  game_id uuid not null references public.games on delete cascade,
  seat smallint not null check (seat between 0 and 5),
  user_id uuid references auth.users on delete set null,
  nickname text not null check (char_length(nickname) between 1 and 16),
  colour smallint not null check (colour between 0 and 5),
  ready boolean not null default false,
  is_bot boolean not null default false,
  last_seen timestamptz not null default now(),
  primary key (game_id, seat)
);
create unique index seats_one_per_user on public.seats (game_id, user_id) where user_id is not null;
create index seats_by_user on public.seats (user_id);

-- What everyone at the table may see.
create table public.game_public (
  game_id uuid primary key references public.games on delete cascade,
  version integer not null,
  state jsonb not null
);

-- One row per hand. Only its owner may read it.
create table public.game_private (
  game_id uuid not null references public.games on delete cascade,
  seat smallint not null,
  user_id uuid references auth.users on delete set null,
  state jsonb not null,
  primary key (game_id, seat)
);
create index game_private_by_user on public.game_private (user_id);

-- The order of the Tide deck. Nobody may read it.
create table public.game_secret (
  game_id uuid primary key references public.games on delete cascade,
  deck jsonb not null
);

-- Public events of each step: the game log, and the proof that a key was used.
create table public.game_actions (
  game_id uuid not null references public.games on delete cascade,
  version integer not null,
  idem_key text not null,
  seat smallint not null,
  events jsonb not null,
  created_at timestamptz not null default now(),
  primary key (game_id, version),
  unique (game_id, idem_key)
);

create table public.rate_limits (
  bucket text primary key,
  window_start timestamptz not null default now(),
  hits integer not null default 1
);

-- ------------------------------------------------------------------ policies
-- Runs as its owner so that the policy on seats does not call itself.
create function public.is_member(p_game uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.seats s where s.game_id = p_game and s.user_id = (select auth.uid()));
$$;

alter table public.games enable row level security;
alter table public.seats enable row level security;
alter table public.game_public enable row level security;
alter table public.game_private enable row level security;
alter table public.game_secret enable row level security;
alter table public.game_actions enable row level security;
alter table public.rate_limits enable row level security;

create policy "players read their game" on public.games for select to authenticated using (public.is_member(id));
create policy "players read the seats" on public.seats for select to authenticated using (public.is_member(game_id));
create policy "players read the table" on public.game_public for select to authenticated using (public.is_member(game_id));
create policy "players read the log" on public.game_actions for select to authenticated using (public.is_member(game_id));
create policy "players read only their own hand" on public.game_private for select to authenticated using (user_id = (select auth.uid()));
-- game_secret and rate_limits have no policy, so no browser can read them.

-- Grants are a second fence behind the policies.
revoke all on public.games, public.seats, public.game_public, public.game_private, public.game_secret, public.game_actions, public.rate_limits from anon, authenticated;
grant select on public.games, public.game_public, public.game_private to authenticated;
grant select (game_id, version, events, created_at) on public.game_actions to authenticated;
grant select (game_id, seat, nickname, colour, ready, is_bot, last_seen) on public.seats to authenticated;
grant all on public.games, public.seats, public.game_public, public.game_private, public.game_secret, public.game_actions, public.rate_limits to service_role;

-- Private Realtime channels: game:<game> for the table, player:<game>:<user> for one hand.
-- Runs as its owner because players may not read seats.user_id themselves.
create function public.can_hear(p_topic text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.seats s
    where s.user_id = (select auth.uid())
      and p_topic in ('game:' || s.game_id::text, 'player:' || s.game_id::text || ':' || s.user_id::text)
  );
$$;

-- There is no insert policy, so browsers can listen but never broadcast.
create policy "players hear their game" on realtime.messages for select to authenticated
using (realtime.messages.extension = 'broadcast' and (select public.can_hear((select realtime.topic()))));
