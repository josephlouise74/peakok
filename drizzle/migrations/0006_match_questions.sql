-- Server-driven question payloads: store the sanitized (answer-stripped)
-- question list at match start so clients render prompts/options supplied by
-- the server instead of reconstructing them — and the answer key — locally
-- from the public seed + bundled deck data. answer_key stays server-only.

alter table public.multiplayer_matches
  add column if not exists questions jsonb;
