-- Server-authoritative answer validation: store the canonical per-question
-- answer key at match start so rooms-api can verify submitted optionIndex
-- instead of trusting client-reported isCorrect. Never exposed to clients.
-- (drizzle-kit generated a full CREATE TABLE diff because the custom 0004
-- migration's snapshot predates the multiplayer tables; this file is trimmed
-- to the additive column only — the tables already exist in prod.)

alter table public.multiplayer_matches
  add column if not exists answer_key jsonb;
