// Temporary baseline probe — measures rooms-api submit_answer latency.
// Disposable anonymous room, cleaned up via leave_room. Not committed.
import { createClient } from "@supabase/supabase-js";
import { config } from "@dotenvx/dotenvx";
config({ path: [".env.local"] });

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const mk = async () => {
  const c = createClient(url, key, { auth: { persistSession: false } });
  const { error } = await c.auth.signInAnonymously();
  if (error) throw error;
  return c;
};
const call = async (c, body) => {
  const t0 = performance.now();
  const { data } = await c.auth.getSession();
  const t1 = performance.now();
  const res = await fetch(`${url}/functions/v1/rooms-api`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${data.session.access_token}` },
    body: JSON.stringify(body),
  });
  const json = await res.json();
  const t2 = performance.now();
  return { status: res.status, body: json, sessionMs: t1 - t0, totalMs: t2 - t0 };
};
const pct = (a, p) => a.slice().sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * p))];

const host = await mk();
const guest = await mk();
let room;
{
  const r = await call(host, { action: "create_room", name: "PerfProbe", deckId: "hiragana", questionCount: 10, maxPlayers: 4 });
  room = r.body.room;
}
await call(guest, { action: "join_room", code: room.code, displayName: "G" });
const st = await call(host, { action: "start_match", roomId: room.id });
const matchId = st.body.match.id;
console.log("match questions:", st.body.match.questions?.length, "seed:", st.body.match.seed);

const lat = [], sess = [];
for (let round = 0; round < 3; round++) {
  // fresh match per round would be ideal; reuse is impossible post-completion,
  // so do 10 answers per player = 20 samples total across 2 matches below.
}
// player A answers q0..q9, player B answers q0..q9 (sequential per player)
for (let qi = 0; qi < 10; qi++) {
  for (const [name, c] of [["host", host], ["guest", guest]]) {
    const r = await call(c, { action: "submit_answer", matchId, questionIndex: qi, optionIndex: null, responseMs: 800 });
    lat.push(r.totalMs); sess.push(r.sessionMs);
    if (r.status !== 200) console.log("FAIL", name, qi, r.status, JSON.stringify(r.body));
  }
}
console.log(`submit_answer n=${lat.length} p50=${pct(lat, 0.5).toFixed(0)}ms p95=${pct(lat, 0.95).toFixed(0)}ms max=${Math.max(...lat).toFixed(0)}ms`);
console.log(`getSession overhead p50=${pct(sess, 0.5).toFixed(1)}ms`);
await call(host, { action: "leave_room", roomId: room.id });
await call(guest, { action: "leave_room", roomId: room.id });
