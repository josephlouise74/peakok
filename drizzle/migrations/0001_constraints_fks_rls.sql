-- Custom migration: CHECK constraints, auth.users FKs, composite
-- ownership FK, and RLS policies. These reference Supabase's managed
-- `auth` schema, which Drizzle does not model — see
-- docs/PEAKOK_DATABASE_AND_DRIZZLE_SCHEMA.md §5/§6.

-- CHECK constraints ----------------------------------------------------

alter table "game_sessions"
  add constraint "game_sessions_game_mode_check"
  check ("game_mode" in ('speedrun', 'survival', 'flashcards', 'typeRomaji', 'learn'));
--> statement-breakpoint
alter table "game_sessions"
  add constraint "game_sessions_status_check"
  check ("status" in ('completed', 'abandoned'));
--> statement-breakpoint
alter table "session_item_feedback"
  add constraint "session_item_feedback_kind_check"
  check ("feedback_kind" in ('incorrect_answer', 'timeout', 'self_grade_again'));
--> statement-breakpoint
alter table "session_item_feedback"
  add constraint "session_item_feedback_question_kind_check"
  check ("question_kind" is null or "question_kind" in ('meaning', 'reading'));
--> statement-breakpoint

-- Ownership FKs to Supabase Auth ----------------------------------------

alter table "game_sessions"
  add constraint "game_sessions_user_id_fkey"
  foreign key ("user_id") references "auth"."users"("id") on delete cascade;
--> statement-breakpoint
alter table "session_item_feedback"
  add constraint "session_item_feedback_user_id_fkey"
  foreign key ("user_id") references "auth"."users"("id") on delete cascade;
--> statement-breakpoint
alter table "user_progress"
  add constraint "user_progress_user_id_fkey"
  foreign key ("user_id") references "auth"."users"("id") on delete cascade;
--> statement-breakpoint

-- Composite ownership FK (Decision E): feedback can only attach to a
-- session owned by the same user, enforced relationally.
alter table "session_item_feedback"
  add constraint "session_item_feedback_session_owner_fk"
  foreign key ("session_id", "user_id")
  references "game_sessions" ("id", "user_id")
  on delete cascade;
--> statement-breakpoint

-- Row Level Security ----------------------------------------------------

alter table "game_sessions" enable row level security;
alter table "session_item_feedback" enable row level security;
alter table "user_progress" enable row level security;
--> statement-breakpoint

create policy "sessions_owner_select" on "game_sessions"
  for select to authenticated using (auth.uid() = user_id);
create policy "sessions_owner_insert" on "game_sessions"
  for insert to authenticated with check (auth.uid() = user_id);
create policy "sessions_owner_update" on "game_sessions"
  for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "sessions_owner_delete" on "game_sessions"
  for delete to authenticated using (auth.uid() = user_id);
--> statement-breakpoint

create policy "feedback_owner_select" on "session_item_feedback"
  for select to authenticated using (auth.uid() = user_id);
create policy "feedback_owner_insert" on "session_item_feedback"
  for insert to authenticated with check (auth.uid() = user_id);
create policy "feedback_owner_delete" on "session_item_feedback"
  for delete to authenticated using (auth.uid() = user_id);
--> statement-breakpoint

create policy "progress_owner_all" on "user_progress"
  for all to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);
--> statement-breakpoint

-- updated_at is server-clock authoritative (Decision F) — maintain it with
-- a trigger rather than trusting client timestamps.
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;
--> statement-breakpoint
create trigger "user_progress_set_updated_at"
  before update on "user_progress"
  for each row execute function public.set_updated_at();
