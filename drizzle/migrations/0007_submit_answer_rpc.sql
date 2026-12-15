-- Atomic submit_answer: one round trip, one transaction.
-- Replicates the rooms-api validation + scoring semantics exactly:
-- sequential ordering, match window, timing bounds, answer-key verdict,
-- 250ms scoring floor, duplicate rejection, progress + standings readback.
-- Returns jsonb: {error,http} on rejection, {error:'legacy'} when the match
-- predates stored answer keys (caller falls back to the TS path), or the
-- full success payload incl. updated player row + sanitized standings.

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
     and user_id = p_user_id;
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

-- callable only by the service role (rooms-api Edge Function); never expose
-- to anon/authenticated clients.
revoke all on function public.submit_mp_answer(uuid, uuid, integer, integer, integer) from public;
revoke all on function public.submit_mp_answer(uuid, uuid, integer, integer, integer) from anon;
revoke all on function public.submit_mp_answer(uuid, uuid, integer, integer, integer) from authenticated;
grant execute on function public.submit_mp_answer(uuid, uuid, integer, integer, integer) to service_role;
