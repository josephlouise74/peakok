// Disposable verification for the multiplayer history endpoints.
// Plays two full matches via rooms-api as throwaway anonymous users, then
// checks my_matches / room_history / match_detail + access control.
// Cleans up by having the host leave (room expires on its own regardless).
import { config } from "@dotenvx/dotenvx";
import { createClient } from "@supabase/supabase-js";

config({ path: [".env.local", ".env"] });
const URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
if (!URL || !KEY) throw new Error("missing supabase env");

async function anon(name) {
  const c = createClient(URL, KEY, { auth: { persistSession: false } });
  const { data, error } = await c.auth.signInAnonymously();
  if (error) throw error;
  return { c, userId: data.user.id, name };
}

async function api(client, body) {
  const { data } = await client.auth.getSession();
  const res = await fetch(`${URL}/functions/v1/rooms-api`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${data.session.access_token}`,
    },
    body: JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  return { status: res.status, body: json };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failures = 0;
function check(label, cond, extra = "") {
  console.log(`${cond ? "PASS" : "FAIL"} ${label}${extra ? " — " + extra : ""}`);
  if (!cond) failures++;
}

const host = await anon("host");
const guest = await anon("guest");
const outsider = await anon("outsider");
console.log("identities:", host.userId.slice(0, 8), guest.userId.slice(0, 8), outsider.userId.slice(0, 8));

// --- match 1 ---
let r = await api(host.c, {
  action: "create_room",
  name: "History Verify",
  deckId: "hiragana",
  questionCount: 5,
  maxPlayers: 4,
  displayName: "HostA",
});
check("create_room", r.status === 200, JSON.stringify(r.body).slice(0, 120));
const roomId = r.body.room.id;
const code = r.body.room.code;

r = await api(guest.c, { action: "join_room", code, displayName: "GuestB" });
check("join_room", r.status === 200, JSON.stringify(r.body).slice(0, 120));

async function playMatch(tag) {
  const s = await api(host.c, { action: "start_match", roomId });
  check(`${tag} start_match`, s.status === 200, JSON.stringify(s.body).slice(0, 160));
  const matchId = s.body.match?.id;
  const qc = s.body.match?.questionCount ?? 5;
  for (const p of [host, guest]) {
    for (let qi = 0; qi < qc; qi++) {
      const a = await api(p.c, {
        action: "submit_answer",
        matchId,
        questionIndex: qi,
        optionIndex: 0,
        responseMs: 500 + qi * 10,
      });
      if (a.status !== 200) console.log(`  submit ${p.name} q${qi}:`, a.status, JSON.stringify(a.body).slice(0, 160));
    }
  }
  const f = await api(host.c, { action: "finish_match", matchId, force: true });
  check(`${tag} finish_match`, f.status === 200, JSON.stringify(f.body).slice(0, 120));
  await sleep(300);
  return matchId;
}

const m1 = await playMatch("match1");

// rematch → match 2 in the SAME room
r = await api(host.c, { action: "rematch", roomId });
check("rematch", r.status === 200, JSON.stringify(r.body).slice(0, 120));
const m2 = await playMatch("match2");
check("distinct match ids", m1 && m2 && m1 !== m2);

// --- history endpoints ---
for (const p of [host, guest]) {
  const mm = await api(p.c, { action: "my_matches", limit: 10 });
  check(`${p.name} my_matches 200`, mm.status === 200);
  const matches = mm.body.matches ?? [];
  check(`${p.name} sees 2 matches`, matches.length === 2, `got ${matches.length}`);
  check(
    `${p.name} match_index 2 then 1`,
    matches[0]?.matchIndex === 2 && matches[1]?.matchIndex === 1,
    JSON.stringify(matches.map((m) => m.matchIndex)),
  );
  check(
    `${p.name} room name/code`,
    matches.every((m) => m.roomName === "History Verify" && m.roomCode === code),
  );
  check(`${p.name} has own rank/score`, matches.every((m) => m.me && typeof m.me.score === "number"));

  const rh = await api(p.c, { action: "room_history", roomId });
  check(`${p.name} room_history 200`, rh.status === 200, JSON.stringify(rh.body).slice(0, 120));
  check(`${p.name} archive has 2 matches`, (rh.body.matches ?? []).length === 2);
  check(`${p.name} archive stats`, rh.body.stats?.totalMatches === 2, JSON.stringify(rh.body.stats));

  for (const mid of [m1, m2]) {
    const md = await api(p.c, { action: "match_detail", matchId: mid });
    check(`${p.name} match_detail ${mid === m1 ? 1 : 2}`, md.status === 200, JSON.stringify(md.body).slice(0, 140));
    if (md.status === 200) {
      check(`  standings=2`, (md.body.match?.standings ?? []).length === 2);
      check(`  review present`, Array.isArray(md.body.match?.review) && md.body.match.review.length === md.body.match.questionCount,
        `review len ${md.body.match?.review?.length}/${md.body.match?.questionCount}`);
      check(`  room linked`, md.body.room?.id === roomId);
    }
  }
}

// --- access control ---
const om = await api(outsider.c, { action: "my_matches", limit: 10 });
check("outsider my_matches empty", om.status === 200 && (om.body.matches ?? []).length === 0);
const orh = await api(outsider.c, { action: "room_history", roomId });
check("outsider room_history 403", orh.status === 403, `${orh.status} ${JSON.stringify(orh.body)}`);
const omd = await api(outsider.c, { action: "match_detail", matchId: m1 });
check("outsider match_detail 403", omd.status === 403, `${omd.status} ${JSON.stringify(omd.body)}`);

// tampered/invalid ids
const bad = await api(host.c, { action: "match_detail", matchId: "not-a-uuid" });
check("bad matchId 400", bad.status === 400, `${bad.status}`);

// cleanup: host leaves (room is completed; will expire anyway)
await api(host.c, { action: "leave_room", roomId }).catch(() => {});
await api(guest.c, { action: "leave_room", roomId }).catch(() => {});

console.log(failures === 0 ? "\nALL CHECKS PASSED" : `\n${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
