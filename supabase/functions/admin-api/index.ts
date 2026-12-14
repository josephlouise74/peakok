// admin-api — privileged read-only backend for the Pekok Nihongo admin
// dashboard. Runs with the service-role key (server-side only) and re-verifies
// the caller's JWT + admin_users assignment on EVERY request. The browser
// never sees the service key; the publishable client just calls
// `supabase.functions.invoke("admin-api", { body })`.
//
// See docs/ADMIN_DASHBOARD_ARCHITECTURE_REVIEW.md.

import { createClient, type SupabaseClient } from "jsr:@supabase/supabase-js@2";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_PAGE_SIZE = 100;

const USER_SORTS = new Set([
  "created_desc",
  "created_asc",
  "last_signin_desc",
  "sessions_desc",
  "duration_desc",
  "activity_desc",
]);
const SESSION_SORTS = new Set(["started_desc", "started_asc", "duration_desc", "score_desc"]);
const FEEDBACK_KINDS = new Set(["incorrect_answer", "timeout", "self_grade_again"]);
const SESSION_STATUSES = new Set(["completed", "abandoned"]);
const GAME_MODES = new Set([
  "speedrun",
  "survival",
  "flashcards",
  "typeRomaji",
  "learn",
  "multiplayer",
]);
const ACTIONS = new Set([
  "overview",
  "list_users",
  "user_overview",
  "user_sessions",
  "session_detail",
  "user_feedback",
]);

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, "Content-Type": "application/json" },
  });
}

function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_RE.test(value);
}

function clampInt(value: unknown, fallback: number, min: number, max: number): number {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.trunc(n)));
}

/** Escape LIKE wildcards so user search input is treated literally. */
function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (m) => `\\${m}`);
}

interface AdminContext {
  adminId: string;
  service: SupabaseClient;
}

async function audit(
  ctx: AdminContext,
  action: string,
  result: "success" | "denied" | "error",
  targetUserId?: string | null,
  sessionId?: string | null,
): Promise<void> {
  try {
    await ctx.service.from("admin_audit_logs").insert({
      admin_user_id: ctx.adminId,
      action,
      target_user_id: targetUserId ?? null,
      session_id: sessionId ?? null,
      result,
    });
  } catch {
    // audit must never break the request path
  }
}

async function requireAdmin(req: Request): Promise<{ ctx: AdminContext } | { response: Response }> {
  const authHeader = req.headers.get("Authorization");
  if (!authHeader?.startsWith("Bearer ")) {
    return { response: json({ error: "Missing authorization token." }, 401) };
  }
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !anonKey || !serviceKey) {
    return { response: json({ error: "Server is not configured." }, 500) };
  }

  // Validate the caller's JWT against the Auth server — the verified user id
  // is authoritative; request parameters are never trusted for identity.
  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: userData, error: userError } = await userClient.auth.getUser();
  if (userError || !userData.user) {
    return { response: json({ error: "Invalid or expired session." }, 401) };
  }

  const service = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // Authoritative role check against admin_users (not the JWT, not email).
  const { data: adminRow, error: adminError } = await service
    .from("admin_users")
    .select("role")
    .eq("user_id", userData.user.id)
    .eq("role", "admin")
    .maybeSingle();
  if (adminError || !adminRow) {
    return { response: json({ error: "Administrator access required." }, 403) };
  }

  return { ctx: { adminId: userData.user.id, service } };
}

/* ------------------------------ actions ------------------------------ */

async function actionOverview(ctx: AdminContext): Promise<Response> {
  const { data: stats, error } = await ctx.service.rpc("admin_overview_stats");
  if (error) return json({ error: "Failed to load overview." }, 500);
  const row = Array.isArray(stats) ? stats[0] : stats;

  const [{ data: recentUsers }, { data: recentSessions }] = await Promise.all([
    ctx.service.rpc("admin_recent_users", { p_limit: 8 }),
    ctx.service
      .from("game_sessions")
      .select(
        "id, user_id, game_mode, deck_id, variant, status, score, answered_count, correct_count, duration_ms, started_at, ended_at",
      )
      .order("started_at", { ascending: false })
      .limit(10),
  ]);

  return json({
    stats: row ?? null,
    recentUsers: recentUsers ?? [],
    recentSessions: recentSessions ?? [],
  });
}

async function actionListUsers(
  ctx: AdminContext,
  body: Record<string, unknown>,
): Promise<Response> {
  const page = clampInt(body.page, 1, 1, 100000);
  const pageSize = clampInt(body.pageSize, 25, 1, MAX_PAGE_SIZE);
  const sort = USER_SORTS.has(String(body.sort)) ? String(body.sort) : "created_desc";
  const provider =
    typeof body.provider === "string" && ["google", "email"].includes(body.provider)
      ? body.provider
      : null;
  const search =
    typeof body.search === "string" && body.search.trim().length > 0
      ? escapeLike(body.search.trim().slice(0, 120))
      : null;

  const { data, error } = await ctx.service.rpc("admin_list_users", {
    p_search: search,
    p_provider: provider,
    p_sort: sort,
    p_page: page,
    p_page_size: pageSize,
  });
  if (error) return json({ error: "Failed to list users." }, 500);

  const rows = (data ?? []) as Record<string, unknown>[];
  const total = rows.length > 0 ? Number(rows[0].total_count) : 0;
  return json({
    users: rows.map((row) => {
      const copy = { ...row };
      delete copy.total_count;
      return copy;
    }),
    total,
    page,
    pageSize,
  });
}

async function actionUserOverview(
  ctx: AdminContext,
  body: Record<string, unknown>,
): Promise<Response> {
  const userId = body.userId;
  if (!isUuid(userId)) return json({ error: "Invalid user id." }, 400);

  const [{ data: modeStats, error: modeError }, { data: authUser }] = await Promise.all([
    ctx.service.rpc("admin_user_mode_stats", { p_user_id: userId }),
    ctx.service.auth.admin.getUserById(userId),
  ]);
  const { data: progress, error: progressError } = await ctx.service
    .from("user_progress")
    .select("data, data_version, revision, updated_at, client_updated_at")
    .eq("user_id", userId)
    .maybeSingle();
  const { count: feedbackCount } = await ctx.service
    .from("session_item_feedback")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId);

  if (modeError) return json({ error: "Failed to load user stats." }, 500);
  // user_progress row may legitimately not exist (user never synced) — only
  // a real query error should fail the request.
  if (progressError) return json({ error: "Failed to load user progress." }, 500);

  const u = authUser?.user;
  return json({
    userId,
    user: u
      ? {
          id: u.id,
          email: u.email ?? null,
          displayName:
            (u.user_metadata?.full_name as string | undefined) ??
            (u.user_metadata?.name as string | undefined) ??
            null,
          avatarUrl: (u.user_metadata?.avatar_url as string | undefined) ?? null,
          provider:
            (u.app_metadata?.provider as string | undefined) ??
            (u.app_metadata?.providers as string[] | undefined)?.[0] ??
            null,
          emailConfirmedAt: u.email_confirmed_at ?? null,
          createdAt: u.created_at ?? null,
          lastSignInAt: u.last_sign_in_at ?? null,
        }
      : null,
    modeStats: modeStats ?? [],
    progress: progress ?? null,
    feedbackCount: feedbackCount ?? 0,
  });
}

async function actionUserSessions(
  ctx: AdminContext,
  body: Record<string, unknown>,
): Promise<Response> {
  const userId = body.userId;
  if (!isUuid(userId)) return json({ error: "Invalid user id." }, 400);
  const page = clampInt(body.page, 1, 1, 100000);
  const pageSize = clampInt(body.pageSize, 25, 1, MAX_PAGE_SIZE);
  const sort = SESSION_SORTS.has(String(body.sort)) ? String(body.sort) : "started_desc";

  let query = ctx.service
    .from("game_sessions")
    .select(
      "id, client_session_id, game_mode, deck_id, variant, status, config, result, score, answered_count, correct_count, best_combo, questions_total, lives_remaining, duration_ms, started_at, ended_at, app_version, created_at",
      { count: "exact" },
    )
    .eq("user_id", userId);

  if (typeof body.gameMode === "string" && GAME_MODES.has(body.gameMode)) {
    query = query.eq("game_mode", body.gameMode);
  }
  if (typeof body.deckId === "string" && body.deckId.length <= 64) {
    query = query.eq("deck_id", body.deckId);
  }
  if (typeof body.status === "string" && SESSION_STATUSES.has(body.status)) {
    query = query.eq("status", body.status);
  }
  if (typeof body.from === "string" && !Number.isNaN(Date.parse(body.from))) {
    query = query.gte("started_at", new Date(body.from).toISOString());
  }
  if (typeof body.to === "string" && !Number.isNaN(Date.parse(body.to))) {
    query = query.lte("started_at", new Date(body.to).toISOString());
  }

  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;
  if (sort === "duration_desc") {
    query = query
      .order("duration_ms", { ascending: false, nullsFirst: false })
      .order("started_at", { ascending: false })
      .order("id", { ascending: false });
  } else if (sort === "score_desc") {
    query = query
      .order("score", { ascending: false, nullsFirst: false })
      .order("started_at", { ascending: false })
      .order("id", { ascending: false });
  } else {
    query = query
      .order("started_at", { ascending: sort === "started_asc" })
      .order("id", { ascending: sort === "started_asc" });
  }

  const { data, error, count } = await query.range(from, to);
  if (error) return json({ error: "Failed to load sessions." }, 500);

  return json({ sessions: data ?? [], total: count ?? 0, page, pageSize });
}

async function actionSessionDetail(
  ctx: AdminContext,
  body: Record<string, unknown>,
): Promise<Response> {
  const userId = body.userId;
  const sessionId = body.sessionId;
  if (!isUuid(userId) || !isUuid(sessionId)) {
    return json({ error: "Invalid user or session id." }, 400);
  }

  const { data: session, error } = await ctx.service
    .from("game_sessions")
    .select("*")
    .eq("id", sessionId)
    .eq("user_id", userId)
    .maybeSingle();
  if (error) return json({ error: "Failed to load session." }, 500);
  if (!session) return json({ error: "Session not found." }, 404);

  const { data: feedback, error: fbError } = await ctx.service
    .from("session_item_feedback")
    .select("*")
    .eq("session_id", sessionId)
    .eq("user_id", userId)
    .order("question_index", { ascending: true });
  if (fbError) return json({ error: "Failed to load session feedback." }, 500);

  return json({ session, feedback: feedback ?? [] });
}

async function actionUserFeedback(
  ctx: AdminContext,
  body: Record<string, unknown>,
): Promise<Response> {
  const userId = body.userId;
  if (!isUuid(userId)) return json({ error: "Invalid user id." }, 400);
  const page = clampInt(body.page, 1, 1, 100000);
  const pageSize = clampInt(body.pageSize, 25, 1, MAX_PAGE_SIZE);

  let query = ctx.service
    .from("session_item_feedback")
    .select("*", { count: "exact" })
    .eq("user_id", userId);
  if (typeof body.kind === "string" && FEEDBACK_KINDS.has(body.kind)) {
    query = query.eq("feedback_kind", body.kind);
  }
  if (typeof body.itemId === "string" && body.itemId.length <= 128) {
    query = query.eq("item_id", body.itemId);
  }

  const from = (page - 1) * pageSize;
  const { data, error, count } = await query
    .order("occurred_at", { ascending: false })
    .order("id", { ascending: false })
    .range(from, from + pageSize - 1);
  if (error) return json({ error: "Failed to load feedback." }, 500);

  return json({ feedback: data ?? [], total: count ?? 0, page, pageSize });
}

/* ------------------------------ entry ------------------------------ */

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "Method not allowed." }, 405);

  const auth = await requireAdmin(req);
  if ("response" in auth) return auth.response;
  const { ctx } = auth;

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return json({ error: "Invalid JSON body." }, 400);
  }

  const action = typeof body.action === "string" ? body.action : "";
  if (!ACTIONS.has(action)) {
    await audit(ctx, action || "unknown", "denied");
    return json({ error: "Unknown action." }, 400);
  }

  const targetUserId = isUuid(body.userId) ? body.userId : null;
  const sessionId = isUuid(body.sessionId) ? body.sessionId : null;

  try {
    let response: Response;
    switch (action) {
      case "overview":
        response = await actionOverview(ctx);
        break;
      case "list_users":
        response = await actionListUsers(ctx, body);
        break;
      case "user_overview":
        response = await actionUserOverview(ctx, body);
        break;
      case "user_sessions":
        response = await actionUserSessions(ctx, body);
        break;
      case "session_detail":
        response = await actionSessionDetail(ctx, body);
        break;
      case "user_feedback":
        response = await actionUserFeedback(ctx, body);
        break;
      default:
        response = json({ error: "Unknown action." }, 400);
    }
    await audit(ctx, action, response.status < 400 ? "success" : "error", targetUserId, sessionId);
    return response;
  } catch (err) {
    console.error("admin-api error", err);
    await audit(ctx, action, "error", targetUserId, sessionId);
    return json({ error: "Internal error." }, 500);
  }
});
