-- Custom migration: admin role table constraints/FKs/RLS/seed, audit log,
-- and service-role-only aggregate functions for the admin Edge Function.
-- See docs/ADMIN_DASHBOARD_ARCHITECTURE_REVIEW.md.

-- CHECK constraints ------------------------------------------------------

alter table "admin_users"
  add constraint "admin_users_role_check"
  check ("role" in ('admin'));
--> statement-breakpoint
alter table "admin_audit_logs"
  add constraint "admin_audit_logs_result_check"
  check ("result" in ('success', 'denied', 'error'));
--> statement-breakpoint

-- Ownership FKs to Supabase Auth -----------------------------------------

alter table "admin_users"
  add constraint "admin_users_user_id_fkey"
  foreign key ("user_id") references "auth"."users"("id") on delete cascade;
--> statement-breakpoint
alter table "admin_users"
  add constraint "admin_users_created_by_fkey"
  foreign key ("created_by") references "auth"."users"("id") on delete set null;
--> statement-breakpoint
alter table "admin_audit_logs"
  add constraint "admin_audit_logs_admin_user_id_fkey"
  foreign key ("admin_user_id") references "auth"."users"("id") on delete cascade;
--> statement-breakpoint
alter table "admin_audit_logs"
  add constraint "admin_audit_logs_target_user_id_fkey"
  foreign key ("target_user_id") references "auth"."users"("id") on delete set null;
--> statement-breakpoint
alter table "admin_audit_logs"
  add constraint "admin_audit_logs_session_id_fkey"
  foreign key ("session_id") references "game_sessions"("id") on delete set null;
--> statement-breakpoint

-- Row Level Security ------------------------------------------------------
-- admin_users: a user may read ONLY their own assignment (drives the Admin
-- nav entry). No write policies — service role only, no self-promotion.
alter table "admin_users" enable row level security;
alter table "admin_audit_logs" enable row level security;
--> statement-breakpoint

create policy "admin_users_select_own" on "admin_users"
  for select to authenticated using (auth.uid() = user_id);
--> statement-breakpoint

-- Belt-and-braces: ensure no default grants expose the audit log to
-- anon/authenticated (RLS already denies; this removes the grant too).
revoke all on "admin_audit_logs" from anon, authenticated;
revoke insert, update, delete on "admin_users" from anon, authenticated;
--> statement-breakpoint

-- Designated administrator seed (idempotent) -------------------------------

insert into "admin_users" ("user_id", "role")
values ('6cc30ee3-7dff-410d-8274-83831177a722', 'admin')
on conflict ("user_id") do nothing;
--> statement-breakpoint

-- Aggregate functions ------------------------------------------------------
-- SECURITY DEFINER so they can read auth.users; EXECUTE is revoked from
-- every client role and granted only to service_role, which is the role
-- the admin Edge Function uses. Never callable by end users.

create or replace function public.admin_overview_stats()
returns table (
  total_users bigint,
  total_sessions bigint,
  total_feedback bigint,
  total_duration_ms bigint,
  total_progress_rows bigint
)
language sql
security definer
set search_path = public, auth
as $$
  select
    (select count(*) from auth.users),
    (select count(*) from public.game_sessions),
    (select count(*) from public.session_item_feedback),
    (select coalesce(sum(duration_ms), 0) from public.game_sessions),
    (select count(*) from public.user_progress);
$$;
--> statement-breakpoint

create or replace function public.admin_recent_users(p_limit integer default 10)
returns table (
  id uuid,
  email text,
  display_name text,
  provider text,
  created_at timestamptz,
  last_sign_in_at timestamptz
)
language sql
security definer
set search_path = public, auth
as $$
  select
    u.id,
    u.email::text,
    coalesce(
      nullif(u.raw_user_meta_data->>'full_name', ''),
      nullif(u.raw_user_meta_data->>'name', ''),
      nullif(split_part(coalesce(u.email, ''), '@', 1), '')
    ) as display_name,
    coalesce(
      nullif(u.raw_app_meta_data->>'provider', ''),
      u.raw_app_meta_data->'providers'->>0,
      'unknown'
    ) as provider,
    u.created_at,
    u.last_sign_in_at
  from auth.users u
  order by u.created_at desc
  limit least(greatest(coalesce(p_limit, 10), 1), 50);
$$;
--> statement-breakpoint

create or replace function public.admin_user_stats(p_user_ids uuid[])
returns table (
  user_id uuid,
  session_count bigint,
  completed_count bigint,
  abandoned_count bigint,
  total_duration_ms bigint,
  total_answered bigint,
  total_correct bigint,
  last_session_at timestamptz
)
language sql
security definer
set search_path = public
as $$
  select
    gs.user_id,
    count(*) as session_count,
    count(*) filter (where gs.status = 'completed') as completed_count,
    count(*) filter (where gs.status = 'abandoned') as abandoned_count,
    coalesce(sum(gs.duration_ms), 0) as total_duration_ms,
    coalesce(sum(gs.answered_count), 0) as total_answered,
    coalesce(sum(gs.correct_count), 0) as total_correct,
    max(gs.started_at) as last_session_at
  from public.game_sessions gs
  where gs.user_id = any(p_user_ids)
  group by gs.user_id;
$$;
--> statement-breakpoint

create or replace function public.admin_user_mode_stats(p_user_id uuid)
returns table (
  game_mode text,
  session_count bigint,
  completed_count bigint,
  abandoned_count bigint,
  total_duration_ms bigint,
  total_answered bigint,
  total_correct bigint,
  avg_score numeric,
  best_score integer,
  last_session_at timestamptz
)
language sql
security definer
set search_path = public
as $$
  select
    gs.game_mode,
    count(*) as session_count,
    count(*) filter (where gs.status = 'completed') as completed_count,
    count(*) filter (where gs.status = 'abandoned') as abandoned_count,
    coalesce(sum(gs.duration_ms), 0) as total_duration_ms,
    coalesce(sum(gs.answered_count), 0) as total_answered,
    coalesce(sum(gs.correct_count), 0) as total_correct,
    avg(gs.score) as avg_score,
    max(gs.score) as best_score,
    max(gs.started_at) as last_session_at
  from public.game_sessions gs
  where gs.user_id = p_user_id
  group by gs.game_mode;
$$;
--> statement-breakpoint

create or replace function public.admin_list_users(
  p_search text default null,
  p_provider text default null,
  p_sort text default 'created_desc',
  p_page integer default 1,
  p_page_size integer default 25
)
returns table (
  id uuid,
  email text,
  display_name text,
  avatar_url text,
  provider text,
  email_confirmed_at timestamptz,
  created_at timestamptz,
  last_sign_in_at timestamptz,
  session_count bigint,
  completed_count bigint,
  total_duration_ms bigint,
  last_session_at timestamptz,
  progress_synced boolean,
  total_count bigint
)
language sql
security definer
set search_path = public, auth
as $$
  with filtered as (
    select
      u.id,
      u.email,
      u.created_at,
      u.last_sign_in_at,
      u.email_confirmed_at,
      coalesce(
        nullif(u.raw_user_meta_data->>'full_name', ''),
        nullif(u.raw_user_meta_data->>'name', ''),
        nullif(split_part(coalesce(u.email::text, ''), '@', 1), '')
      ) as display_name,
      nullif(u.raw_user_meta_data->>'avatar_url', '') as avatar_url,
      coalesce(
        nullif(u.raw_app_meta_data->>'provider', ''),
        u.raw_app_meta_data->'providers'->>0,
        'unknown'
      ) as provider
    from auth.users u
    where
      (p_search is null or p_search = ''
        or u.email::text ilike '%' || p_search || '%'
        or coalesce(u.raw_user_meta_data->>'full_name', '') ilike '%' || p_search || '%'
        or coalesce(u.raw_user_meta_data->>'name', '') ilike '%' || p_search || '%'
        or u.id::text ilike '%' || p_search || '%')
      and (
        p_provider is null or p_provider = '' or p_provider = 'all'
        or coalesce(
             nullif(u.raw_app_meta_data->>'provider', ''),
             u.raw_app_meta_data->'providers'->>0,
             'unknown'
           ) = p_provider
      )
  ),
  stats as (
    select
      gs.user_id,
      count(*) as session_count,
      count(*) filter (where gs.status = 'completed') as completed_count,
      coalesce(sum(gs.duration_ms), 0) as total_duration_ms,
      max(gs.started_at) as last_session_at
    from public.game_sessions gs
    group by gs.user_id
  ),
  prog as (
    select up.user_id from public.user_progress up
  )
  select
    f.id,
    f.email::text,
    f.display_name,
    f.avatar_url,
    f.provider,
    f.email_confirmed_at,
    f.created_at,
    f.last_sign_in_at,
    coalesce(s.session_count, 0) as session_count,
    coalesce(s.completed_count, 0) as completed_count,
    coalesce(s.total_duration_ms, 0) as total_duration_ms,
    s.last_session_at,
    (p.user_id is not null) as progress_synced,
    count(*) over () as total_count
  from filtered f
  left join stats s on s.user_id = f.id
  left join prog p on p.user_id = f.id
  order by
    case when p_sort = 'created_asc' then f.created_at end asc nulls last,
    case when p_sort = 'created_desc' then f.created_at end desc nulls last,
    case when p_sort = 'last_signin_desc' then f.last_sign_in_at end desc nulls last,
    case when p_sort = 'sessions_desc' then coalesce(s.session_count, 0) end desc,
    case when p_sort = 'duration_desc' then coalesce(s.total_duration_ms, 0) end desc,
    case when p_sort = 'activity_desc' then coalesce(s.last_session_at, f.created_at) end desc nulls last,
    f.created_at desc
  limit least(greatest(coalesce(p_page_size, 25), 1), 100)
  offset (greatest(coalesce(p_page, 1), 1) - 1) * least(greatest(coalesce(p_page_size, 25), 1), 100);
$$;
--> statement-breakpoint

-- Lock down execution: service_role only ----------------------------------

revoke all on function public.admin_overview_stats() from public, anon, authenticated;
revoke all on function public.admin_recent_users(integer) from public, anon, authenticated;
revoke all on function public.admin_user_stats(uuid[]) from public, anon, authenticated;
revoke all on function public.admin_user_mode_stats(uuid) from public, anon, authenticated;
revoke all on function public.admin_list_users(text, text, text, integer, integer) from public, anon, authenticated;
--> statement-breakpoint

grant execute on function public.admin_overview_stats() to service_role;
grant execute on function public.admin_recent_users(integer) to service_role;
grant execute on function public.admin_user_stats(uuid[]) to service_role;
grant execute on function public.admin_user_mode_stats(uuid) to service_role;
grant execute on function public.admin_list_users(text, text, text, integer, integer) to service_role;
