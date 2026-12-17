-- Multiplayer v2 Phase 02: player surrender.
--
-- 1. multiplayer_match_players.status gains 'surrendered' — a terminal,
--    voluntary match-exit state distinct from 'finished' (all questions
--    answered) and 'forfeited' (disconnect grace / host end). Surrendered
--    players keep score/correct/answered/answers but receive no official
--    rank (finalizeMatch ranks finishers only — see rooms-api).
-- 2. multiplayer_match_players.surrendered_at — when the surrender committed.
-- 3. public.surrender_mp_match — security-definer RPC mirroring the
--    submit_mp_answer invariants (membership, in_progress match, disconnect
--    grace, active-status guard). Idempotent: repeating the call returns the
--    already-surrendered state instead of erroring. The terminal transition
--    is a single conditional UPDATE ... WHERE status='active', so it races
--    safely with answer submissions: whichever commits first wins, and the
--    answer RPCs' own `status <> 'active'` guard rejects later answers.
-- 4. submit_mp_answer / submit_mp_typed_answer are CREATE OR REPLACEd
--    byte-identical EXCEPT the match-player read gains `FOR UPDATE`. Without
--    the row lock, an answer RPC could read status='active', then a
--    concurrent surrender could commit, then the answer's unconditional
--    UPDATE would resurrect the surrendered player and score a post-surrender
--    answer. FOR UPDATE serializes all terminal transitions on the
--    match_player row: the loser re-reads the committed status and is
--    rejected by its own `status <> 'active'` guard.

alter table public.multiplayer_match_players
  drop constraint if exists multiplayer_match_players_status_check;
alter table public.multiplayer_match_players
  add constraint multiplayer_match_players_status_check
  check (status = any (array['active','finished','surrendered','forfeited']));

alter table public.multiplayer_match_players
  add column if not exists surrendered_at timestamptz;

create or replace function public.surrender_mp_match(
  p_match_id uuid,
  p_user_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_match public.multiplayer_matches%rowtype;
  v_member public.multiplayer_room_players%rowtype;
  v_mp public.multiplayer_match_players%rowtype;
  v_updated public.multiplayer_match_players%rowtype;
  v_pending integer;
  v_now timestamptz := now();
begin
  select * into v_match
    from public.multiplayer_matches
   where id = p_match_id;
  if not found then
    return jsonb_build_object('error', 'not_found', 'http', 404);
  end if;
  if v_match.status <> 'in_progress' then
    return jsonb_build_object('error', 'match_over', 'http', 409);
  end if;

  select * into v_member
    from public.multiplayer_room_players
   where room_id = v_match.room_id
     and user_id = p_user_id
     and status <> 'left';
  if not found then
    return jsonb_build_object('error', 'not_a_member', 'http', 403);
  end if;

  select * into v_mp
    from public.multiplayer_match_players
   where match_id = p_match_id
     and user_id = p_user_id
   for update;
  if not found then
    return jsonb_build_object('error', 'not_in_match', 'http', 403);
  end if;

  -- idempotent: already surrendered → return current state, no transition.
  -- Checked BEFORE the grace rule so a retry after a dropped connection
  -- still confirms the committed surrender instead of erroring.
  if v_mp.status = 'surrendered' then
    select count(*) into v_pending
      from public.multiplayer_match_players
     where match_id = p_match_id and status = 'active';
    return jsonb_build_object(
      'ok', true,
      'already_surrendered', true,
      'player', to_jsonb(v_mp),
      'pending_active', v_pending,
      'room_id', v_match.room_id,
      'match_id', p_match_id,
      'standings', coalesce((
        select jsonb_agg(row_to_json(t))
          from (
            select id, room_player_id, user_id, display_name, score,
                   correct_count, answered_count, duration_ms, rank,
                   status, finished_at
              from public.multiplayer_match_players
             where match_id = p_match_id
             order by score desc
          ) t
      ), '[]'::jsonb)
    );
  end if;

  -- same grace rule as answer submission: a player past the disconnect
  -- window cannot act until they rejoin (surrender is explicit, never
  -- inferred from a dropped connection)
  if v_member.last_seen_at < v_now - interval '120 seconds'
     and v_member.status <> 'finished' then
    return jsonb_build_object('error', 'disconnected', 'http', 409);
  end if;
  if v_mp.status <> 'active' then
    return jsonb_build_object('error', 'not_active', 'http', 409);
  end if;

  -- conditional transition: exactly one of {answer commit, surrender,
  -- finish, finalize} wins the row; losers see the post-commit state.
  update public.multiplayer_match_players
     set status = 'surrendered',
         surrendered_at = v_now,
         duration_ms = greatest(0, (extract(epoch from (v_now - v_match.started_at)) * 1000)::integer)
   where id = v_mp.id
     and status = 'active'
  returning * into v_updated;

  if not found then
    -- lost the race (finished/forfeited/surrendered concurrently) — report
    -- the authoritative current row rather than erroring
    select * into v_mp
      from public.multiplayer_match_players
     where id = v_mp.id;
    return jsonb_build_object(
      'ok', false,
      'error', 'not_active',
      'http', 409,
      'player', to_jsonb(v_mp)
    );
  end if;

  -- room membership is untouched: surrender is match-scoped. Refresh
  -- last_seen_at so the member doesn't look disconnected to peers.
  update public.multiplayer_room_players
     set last_seen_at = v_now
   where id = v_member.id;

  select count(*) into v_pending
    from public.multiplayer_match_players
   where match_id = p_match_id and status = 'active';

  return jsonb_build_object(
    'ok', true,
    'already_surrendered', false,
    'player', to_jsonb(v_updated),
    'pending_active', v_pending,
    'room_id', v_match.room_id,
    'match_id', p_match_id,
    'standings', coalesce((
      select jsonb_agg(row_to_json(t))
        from (
          select id, room_player_id, user_id, display_name, score,
                 correct_count, answered_count, duration_ms, rank,
                 status, finished_at
            from public.multiplayer_match_players
           where match_id = p_match_id
           order by score desc
        ) t
    ), '[]'::jsonb)
  );
end;
$fn$;

revoke all on function public.surrender_mp_match(uuid, uuid) from public;
revoke all on function public.surrender_mp_match(uuid, uuid) from anon;
revoke all on function public.surrender_mp_match(uuid, uuid) from authenticated;
grant execute on function public.surrender_mp_match(uuid, uuid) to service_role;


-- ---------------------------------------------------------------
-- Race hardening: lock the match_player row for the whole answer
-- transaction so a concurrent surrender/finish cannot be overwritten
-- by this function unconditional player UPDATE. Bodies are
-- byte-identical to migration 20261216120001 except the added
-- FOR UPDATE on the v_mp SELECT.
-- ---------------------------------------------------------------

create or replace function public.submit_mp_answer(
  p_match_id uuid,
  p_user_id uuid,
  p_question_index integer,
  p_option_index integer,
  p_response_ms integer
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_match public.multiplayer_matches%rowtype;
  v_member public.multiplayer_room_players%rowtype;
  v_mp public.multiplayer_match_players%rowtype;
  v_updated public.multiplayer_match_players%rowtype;
  v_entry jsonb;
  v_expected_i integer;
  v_is_correct boolean;
  v_score_ms integer;
  v_points integer;
  v_answered integer;
  v_correct integer;
  v_score integer;
  v_finished boolean;
  v_pending integer;
  v_now timestamptz := now();
  v_elapsed_ms bigint;
begin
  select * into v_match
    from public.multiplayer_matches
   where id = p_match_id;
  if not found then
    return jsonb_build_object('error', 'not_found', 'http', 404);
  end if;
  if v_match.status <> 'in_progress' then
    return jsonb_build_object('error', 'match_over', 'http', 409);
  end if;
  -- legacy matches (pre answer_key) cannot be validated in SQL — the edge
  -- function rebuilds the key via the bundled engine and uses its own path.
  if v_match.answer_key is null or jsonb_typeof(v_match.answer_key) <> 'array' then
    return jsonb_build_object('error', 'legacy', 'http', 0);
  end if;

  select * into v_member
    from public.multiplayer_room_players
   where room_id = v_match.room_id
     and user_id = p_user_id
     and status <> 'left';
  if not found then
    return jsonb_build_object('error', 'not_a_member', 'http', 403);
  end if;
  if v_member.last_seen_at < v_now - interval '120 seconds'
     and v_member.status <> 'finished' then
    return jsonb_build_object('error', 'disconnected', 'http', 409);
  end if;

  select * into v_mp
    from public.multiplayer_match_players
   where match_id = p_match_id
     and user_id = p_user_id
   for update;
  if not found then
    return jsonb_build_object('error', 'not_in_match', 'http', 403);
  end if;
  if v_mp.status <> 'active' then
    return jsonb_build_object('error', 'not_active', 'http', 409);
  end if;

  if p_question_index is null
     or p_question_index < 0
     or p_question_index >= v_match.question_count then
    return jsonb_build_object('error', 'invalid_question', 'http', 400);
  end if;
  if p_question_index <> v_mp.answered_count then
    return jsonb_build_object('error', 'out_of_order', 'http', 409);
  end if;
  v_elapsed_ms := (extract(epoch from (v_now - v_match.started_at)) * 1000)::bigint;
  if v_elapsed_ms < -30000 or v_elapsed_ms > 1900000 then
    return jsonb_build_object('error', 'match_window', 'http', 409);
  end if;
  if p_response_ms is null or p_response_ms < 0 or p_response_ms > 120000 then
    return jsonb_build_object('error', 'invalid_timing', 'http', 400);
  end if;

  v_entry := v_match.answer_key -> p_question_index;
  if v_entry is null then
    return jsonb_build_object('error', 'engine_error', 'http', 500);
  end if;
  -- typeRomaji questions have no option index — they must go through
  -- submit_mp_typed_answer so the accepted-romaji list is enforced.
  if v_entry ->> 't' = 'type' then
    return jsonb_build_object('error', 'invalid_answer', 'http', 400);
  end if;
  v_expected_i := (v_entry ->> 'i')::integer;
  if p_option_index is not null
     and (p_option_index < 0
          or p_option_index >= coalesce((v_entry ->> 'options')::integer, 0)) then
    return jsonb_build_object('error', 'invalid_option', 'http', 400);
  end if;

  v_is_correct := p_option_index is not null and p_option_index = v_expected_i;
  -- scoring floor + speed bonus, identical to speedrunPoints(max(ms,250))
  v_score_ms := greatest(p_response_ms, 250);
  v_points := case
    when v_is_correct then
      100 + greatest(0, round(50 * (1 - v_score_ms / 8000.0))::integer)
    else 0
  end;

  begin
    insert into public.multiplayer_match_answers
      (match_id, match_player_id, question_index, option_index,
       is_correct, response_ms, points)
    values
      (p_match_id, v_mp.id, p_question_index, p_option_index,
       v_is_correct, p_response_ms, v_points);
  exception when unique_violation then
    return jsonb_build_object('error', 'duplicate', 'http', 409);
  end;

  v_answered := v_mp.answered_count + 1;
  v_correct := v_mp.correct_count + case when v_is_correct then 1 else 0 end;
  v_score := v_mp.score + v_points;
  v_finished := v_answered >= v_match.question_count;

  update public.multiplayer_match_players
     set answered_count = v_answered,
         correct_count = v_correct,
         score = v_score,
         status = case when v_finished then 'finished' else 'active' end,
         finished_at = case when v_finished then v_now else null end
   where id = v_mp.id
  returning * into v_updated;

  update public.multiplayer_room_players
     set status = case when v_finished then 'finished' else 'active' end,
         last_seen_at = v_now
   where id = v_member.id;

  -- active players remaining AFTER this update (self excluded when finished)
  select count(*) into v_pending
    from public.multiplayer_match_players
   where match_id = p_match_id and status = 'active';

  return jsonb_build_object(
    'ok', true,
    'player', to_jsonb(v_updated),
    'finished', v_finished,
    'pending_active', v_pending,
    'isCorrect', v_is_correct,
    'answerLabel', v_entry ->> 'label',
    'accepted', v_entry -> 'accepted',
    'room_id', v_match.room_id,
    'match_id', p_match_id,
    'standings', coalesce((
      select jsonb_agg(row_to_json(t))
        from (
          select id, room_player_id, user_id, display_name, score,
                 correct_count, answered_count, duration_ms, rank,
                 status, finished_at
            from public.multiplayer_match_players
           where match_id = p_match_id
           order by score desc
        ) t
    ), '[]'::jsonb)
  );
end;
$fn$;

revoke all on function public.submit_mp_answer(uuid, uuid, integer, integer, integer) from public;
revoke all on function public.submit_mp_answer(uuid, uuid, integer, integer, integer) from anon;
revoke all on function public.submit_mp_answer(uuid, uuid, integer, integer, integer) from authenticated;
grant execute on function public.submit_mp_answer(uuid, uuid, integer, integer, integer) to service_role;

create or replace function public.submit_mp_typed_answer(
  p_match_id uuid,
  p_user_id uuid,
  p_question_index integer,
  p_answer_text text,
  p_response_ms integer
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_match public.multiplayer_matches%rowtype;
  v_member public.multiplayer_room_players%rowtype;
  v_mp public.multiplayer_match_players%rowtype;
  v_updated public.multiplayer_match_players%rowtype;
  v_entry jsonb;
  v_norm text;
  v_stored text;
  v_is_correct boolean;
  v_score_ms integer;
  v_points integer;
  v_answered integer;
  v_correct integer;
  v_score integer;
  v_finished boolean;
  v_pending integer;
  v_now timestamptz := now();
  v_elapsed_ms bigint;
begin
  select * into v_match
    from public.multiplayer_matches
   where id = p_match_id;
  if not found then
    return jsonb_build_object('error', 'not_found', 'http', 404);
  end if;
  if v_match.status <> 'in_progress' then
    return jsonb_build_object('error', 'match_over', 'http', 409);
  end if;
  if v_match.answer_key is null or jsonb_typeof(v_match.answer_key) <> 'array' then
    return jsonb_build_object('error', 'legacy', 'http', 0);
  end if;

  select * into v_member
    from public.multiplayer_room_players
   where room_id = v_match.room_id
     and user_id = p_user_id
     and status <> 'left';
  if not found then
    return jsonb_build_object('error', 'not_a_member', 'http', 403);
  end if;
  if v_member.last_seen_at < v_now - interval '120 seconds'
     and v_member.status <> 'finished' then
    return jsonb_build_object('error', 'disconnected', 'http', 409);
  end if;

  select * into v_mp
    from public.multiplayer_match_players
   where match_id = p_match_id
     and user_id = p_user_id
   for update;
  if not found then
    return jsonb_build_object('error', 'not_in_match', 'http', 403);
  end if;
  if v_mp.status <> 'active' then
    return jsonb_build_object('error', 'not_active', 'http', 409);
  end if;

  if p_question_index is null
     or p_question_index < 0
     or p_question_index >= v_match.question_count then
    return jsonb_build_object('error', 'invalid_question', 'http', 400);
  end if;
  if p_question_index <> v_mp.answered_count then
    return jsonb_build_object('error', 'out_of_order', 'http', 409);
  end if;
  v_elapsed_ms := (extract(epoch from (v_now - v_match.started_at)) * 1000)::bigint;
  if v_elapsed_ms < -30000 or v_elapsed_ms > 1900000 then
    return jsonb_build_object('error', 'match_window', 'http', 409);
  end if;
  if p_response_ms is null or p_response_ms < 0 or p_response_ms > 120000 then
    return jsonb_build_object('error', 'invalid_timing', 'http', 400);
  end if;
  if p_answer_text is null or char_length(p_answer_text) > 200 then
    return jsonb_build_object('error', 'invalid_answer', 'http', 400);
  end if;

  v_entry := v_match.answer_key -> p_question_index;
  if v_entry is null then
    return jsonb_build_object('error', 'engine_error', 'http', 500);
  end if;
  -- typed submissions are only meaningful for typeRomaji questions
  if v_entry ->> 't' is distinct from 'type'
     or jsonb_typeof(v_entry -> 'accepted') is distinct from 'array' then
    return jsonb_build_object('error', 'invalid_answer', 'http', 400);
  end if;

  -- validation normalization mirrors the client normalizeRecallText:
  -- lowercase, non-alphanumeric runs collapse to one space, edges trimmed.
  -- Accepted values in the answer key are already normalized romaji.
  v_norm := btrim(regexp_replace(
    regexp_replace(lower(btrim(p_answer_text)), '[^a-z0-9]+', ' ', 'g'),
    ' +', ' ', 'g'));
  -- stored text preserves what the player typed (the edge function already
  -- strips control characters; bounded by the answer_text check constraint)
  -- so historical review shows the real submission, not the normalized form.
  v_stored := nullif(left(btrim(p_answer_text), 100), '');

  select exists (
    select 1
      from jsonb_array_elements_text(v_entry -> 'accepted') a
     where a = v_norm
  ) into v_is_correct;

  v_score_ms := greatest(p_response_ms, 250);
  v_points := case
    when v_is_correct then
      100 + greatest(0, round(50 * (1 - v_score_ms / 8000.0))::integer)
    else 0
  end;

  begin
    insert into public.multiplayer_match_answers
      (match_id, match_player_id, question_index, option_index,
       answer_text, is_correct, response_ms, points)
    values
      (p_match_id, v_mp.id, p_question_index, null,
       v_stored, v_is_correct, p_response_ms, v_points);
  exception when unique_violation then
    return jsonb_build_object('error', 'duplicate', 'http', 409);
  end;

  v_answered := v_mp.answered_count + 1;
  v_correct := v_mp.correct_count + case when v_is_correct then 1 else 0 end;
  v_score := v_mp.score + v_points;
  v_finished := v_answered >= v_match.question_count;

  update public.multiplayer_match_players
     set answered_count = v_answered,
         correct_count = v_correct,
         score = v_score,
         status = case when v_finished then 'finished' else 'active' end,
         finished_at = case when v_finished then v_now else null end
   where id = v_mp.id
  returning * into v_updated;

  update public.multiplayer_room_players
     set status = case when v_finished then 'finished' else 'active' end,
         last_seen_at = v_now
   where id = v_member.id;

  select count(*) into v_pending
    from public.multiplayer_match_players
   where match_id = p_match_id and status = 'active';

  return jsonb_build_object(
    'ok', true,
    'player', to_jsonb(v_updated),
    'finished', v_finished,
    'pending_active', v_pending,
    'isCorrect', v_is_correct,
    'answerLabel', v_entry ->> 'label',
    'accepted', v_entry -> 'accepted',
    'room_id', v_match.room_id,
    'match_id', p_match_id,
    'standings', coalesce((
      select jsonb_agg(row_to_json(t))
        from (
          select id, room_player_id, user_id, display_name, score,
                 correct_count, answered_count, duration_ms, rank,
                 status, finished_at
            from public.multiplayer_match_players
           where match_id = p_match_id
           order by score desc
        ) t
    ), '[]'::jsonb)
  );
end;
$fn$;

revoke all on function public.submit_mp_typed_answer(uuid, uuid, integer, text, integer) from public;
revoke all on function public.submit_mp_typed_answer(uuid, uuid, integer, text, integer) from anon;
revoke all on function public.submit_mp_typed_answer(uuid, uuid, integer, text, integer) from authenticated;
grant execute on function public.submit_mp_typed_answer(uuid, uuid, integer, text, integer) to service_role;
