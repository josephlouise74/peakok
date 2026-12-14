-- Custom migration: multiplayer rooms/matches + user_profiles + realtime
-- authorization + game_mode 'multiplayer' widening.
-- All multiplayer tables are service-role only (no client RLS policies);
-- clients go through the rooms-api Edge Function. realtime.messages
-- policies authorize private room channels by membership.

-- ---------------------------------------------------------------------------
-- user_profiles: app-level profile (display name) — owner-scoped.
-- ---------------------------------------------------------------------------

create table if not exists public.user_profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default '' check (char_length(display_name) <= 40),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.user_profiles enable row level security;

create policy "user_profiles_owner_all"
  on public.user_profiles
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- ---------------------------------------------------------------------------
-- multiplayer_rooms
-- ---------------------------------------------------------------------------

create table if not exists public.multiplayer_rooms (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null check (char_length(name) between 1 and 40),
  passcode_hash text,
  passcode_salt text,
  host_user_id uuid not null references auth.users (id),
  status text not null default 'waiting'
    check (status in ('waiting', 'starting', 'in_progress', 'completed', 'cancelled', 'expired')),
  settings jsonb not null default '{}'::jsonb,
  seed text,
  starts_at timestamptz,
  created_by uuid references auth.users (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  expires_at timestamptz not null,
  failed_passcode_attempts integer not null default 0,
  passcode_locked_until timestamptz
);

create index if not exists multiplayer_rooms_status_expires_idx
  on public.multiplayer_rooms (status, expires_at);

alter table public.multiplayer_rooms enable row level security;
-- no client policies: all access via rooms-api (service role)

-- ---------------------------------------------------------------------------
-- multiplayer_room_players
-- ---------------------------------------------------------------------------

create table if not exists public.multiplayer_room_players (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.multiplayer_rooms (id) on delete cascade,
  user_id uuid not null references auth.users (id),
  display_name text not null check (char_length(display_name) between 1 and 20),
  role text not null default 'member' check (role in ('host', 'member')),
  status text not null default 'joined'
    check (status in ('joined', 'ready', 'active', 'finished', 'disconnected', 'forfeited', 'left')),
  is_ready boolean not null default false,
  joined_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  unique (room_id, user_id)
);

create index if not exists multiplayer_room_players_room_idx
  on public.multiplayer_room_players (room_id);
create index if not exists multiplayer_room_players_user_idx
  on public.multiplayer_room_players (user_id);

alter table public.multiplayer_room_players enable row level security;
-- no client policies: all access via rooms-api (service role)

-- ---------------------------------------------------------------------------
-- multiplayer_matches
-- ---------------------------------------------------------------------------

create table if not exists public.multiplayer_matches (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.multiplayer_rooms (id) on delete cascade,
  match_index integer not null default 1,
  seed text not null,
  status text not null default 'in_progress'
    check (status in ('in_progress', 'completed', 'cancelled')),
  settings_snapshot jsonb not null default '{}'::jsonb,
  question_count integer not null,
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  unique (room_id, match_index)
);

create index if not exists multiplayer_matches_room_idx
  on public.multiplayer_matches (room_id);

alter table public.multiplayer_matches enable row level security;
-- no client policies

-- ---------------------------------------------------------------------------
-- multiplayer_match_players
-- ---------------------------------------------------------------------------

create table if not exists public.multiplayer_match_players (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references public.multiplayer_matches (id) on delete cascade,
  room_player_id uuid not null references public.multiplayer_room_players (id) on delete cascade,
  user_id uuid not null references auth.users (id),
  display_name text not null,
  score integer not null default 0,
  correct_count integer not null default 0,
  answered_count integer not null default 0,
  duration_ms integer,
  rank integer,
  status text not null default 'active'
    check (status in ('active', 'finished', 'forfeited')),
  finished_at timestamptz,
  created_at timestamptz not null default now(),
  unique (match_id, room_player_id)
);

create index if not exists multiplayer_match_players_match_idx
  on public.multiplayer_match_players (match_id);
create index if not exists multiplayer_match_players_user_idx
  on public.multiplayer_match_players (user_id);

alter table public.multiplayer_match_players enable row level security;
-- no client policies

-- ---------------------------------------------------------------------------
-- multiplayer_match_answers — per-answer audit + dedupe + future history
-- ---------------------------------------------------------------------------

create table if not exists public.multiplayer_match_answers (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references public.multiplayer_matches (id) on delete cascade,
  match_player_id uuid not null references public.multiplayer_match_players (id) on delete cascade,
  question_index integer not null,
  option_index integer,
  is_correct boolean not null,
  response_ms integer not null,
  points integer not null,
  created_at timestamptz not null default now(),
  unique (match_id, match_player_id, question_index)
);

create index if not exists multiplayer_match_answers_match_idx
  on public.multiplayer_match_answers (match_id);

alter table public.multiplayer_match_answers enable row level security;
-- no client policies

-- ---------------------------------------------------------------------------
-- multiplayer_rate_limits — fixed-window counters for join/passcode/create
-- ---------------------------------------------------------------------------

create table if not exists public.multiplayer_rate_limits (
  bucket text primary key,
  window_started_at timestamptz not null,
  count integer not null default 0
);

alter table public.multiplayer_rate_limits enable row level security;
-- no client policies (service role only)

-- ---------------------------------------------------------------------------
-- Private Realtime channel authorization
-- Channel topic = room UUID (clients join `supabase.channel(roomId,
-- { config: { private: true } })`). Policies extract the UUID from the topic
-- and require an active (non-left) membership row for auth.uid().
-- ---------------------------------------------------------------------------

create or replace function public.is_room_channel_member()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.multiplayer_room_players rp
    where rp.room_id = (
        select (regexp_match((select realtime.topic()),
          '[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}'))[1]::uuid
      )
      and rp.user_id = (select auth.uid())
      and rp.status <> 'left'
  );
$$;

revoke all on function public.is_room_channel_member() from public;
grant execute on function public.is_room_channel_member() to authenticated;

-- broadcast + presence, read and write, for room members only
drop policy if exists "room_members_can_read_room_channels" on realtime.messages;
create policy "room_members_can_read_room_channels"
  on realtime.messages
  for select
  to authenticated
  using (
    realtime.messages.extension in ('broadcast', 'presence')
    and (select public.is_room_channel_member())
  );

drop policy if exists "room_members_can_send_room_channels" on realtime.messages;
create policy "room_members_can_send_room_channels"
  on realtime.messages
  for insert
  to authenticated
  with check (
    realtime.messages.extension in ('broadcast', 'presence')
    and (select public.is_room_channel_member())
  );

-- ---------------------------------------------------------------------------
-- game_sessions: allow 'multiplayer' mode (additive widening)
-- ---------------------------------------------------------------------------

alter table public.game_sessions
  drop constraint if exists game_sessions_game_mode_check;

alter table public.game_sessions
  add constraint game_sessions_game_mode_check
  check ("game_mode" in ('speedrun', 'survival', 'flashcards', 'typeRomaji', 'learn', 'multiplayer'));
