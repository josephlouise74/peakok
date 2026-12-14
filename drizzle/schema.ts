import {
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

/**
 * Canonical Drizzle schema for PEAKOK game history + progress sync.
 * See docs/PEAKOK_DATABASE_AND_DRIZZLE_SCHEMA.md.
 *
 * NOTE: FKs to auth.users, the composite feedback→session ownership FK,
 * CHECK constraints, and RLS policies live in hand-written custom
 * migrations (drizzle-kit generate --custom) — they reference Supabase's
 * managed `auth` schema which Drizzle must not own.
 */

export const gameSessions = pgTable(
  "game_sessions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    clientSessionId: uuid("client_session_id").notNull(),
    userId: uuid("user_id").notNull(),
    gameMode: text("game_mode").notNull(),
    deckId: text("deck_id"),
    variant: text("variant").notNull().default("deck"),
    status: text("status").notNull(),
    config: jsonb("config").notNull().default({}),
    result: jsonb("result").notNull().default({}),
    score: integer("score"),
    answeredCount: integer("answered_count").notNull().default(0),
    correctCount: integer("correct_count").notNull().default(0),
    bestCombo: integer("best_combo"),
    questionsTotal: integer("questions_total"),
    livesRemaining: integer("lives_remaining"),
    durationMs: integer("duration_ms"),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull(),
    endedAt: timestamp("ended_at", { withTimezone: true }),
    appVersion: text("app_version"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("game_sessions_user_client_uq").on(t.userId, t.clientSessionId),
    // composite-FK target so feedback can only attach to a same-user session
    uniqueIndex("game_sessions_id_user_uq").on(t.id, t.userId),
    index("game_sessions_user_started_idx").on(t.userId, t.startedAt),
    // stable keyset pagination for admin history (started_at DESC, id DESC)
    index("game_sessions_user_started_id_idx").on(t.userId, t.startedAt, t.id),
    index("game_sessions_user_mode_idx").on(t.userId, t.gameMode, t.startedAt),
    index("game_sessions_user_deck_idx").on(t.userId, t.deckId, t.startedAt),
  ],
);

export const sessionItemFeedback = pgTable(
  "session_item_feedback",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    sessionId: uuid("session_id").notNull(),
    userId: uuid("user_id").notNull(),
    clientFeedbackId: uuid("client_feedback_id").notNull(),
    feedbackKind: text("feedback_kind").notNull(),
    itemId: text("item_id").notNull(),
    itemLabel: text("item_label").notNull(),
    originDeckId: text("origin_deck_id"),
    questionKind: text("question_kind"),
    questionIndex: integer("question_index").notNull(),
    // NULL for timeout/self_grade_again — never fabricate a submission
    chosen: text("chosen"),
    correctAnswer: text("correct_answer"),
    responseMs: integer("response_ms"),
    occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull(),
    snapshot: jsonb("snapshot").notNull().default({}),
  },
  (t) => [
    uniqueIndex("session_item_feedback_session_client_uq").on(t.sessionId, t.clientFeedbackId),
    index("session_item_feedback_user_item_idx").on(t.userId, t.itemId),
    index("session_item_feedback_user_occurred_idx").on(t.userId, t.occurredAt),
    index("session_item_feedback_user_kind_idx").on(t.userId, t.feedbackKind, t.occurredAt),
    index("session_item_feedback_session_idx").on(t.sessionId),
  ],
);

/**
 * Admin role assignments. Writes are service-role only (Edge Function /
 * SQL) — RLS exposes only a user's own row for navigation checks.
 * See docs/ADMIN_DASHBOARD_ARCHITECTURE_REVIEW.md.
 */
export const adminUsers = pgTable("admin_users", {
  userId: uuid("user_id").primaryKey(),
  role: text("role").notNull().default("admin"),
  createdBy: uuid("created_by"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Admin action audit trail — service-role only, no client policies. */
export const adminAuditLogs = pgTable(
  "admin_audit_logs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    adminUserId: uuid("admin_user_id").notNull(),
    action: text("action").notNull(),
    targetUserId: uuid("target_user_id"),
    sessionId: uuid("session_id"),
    result: text("result").notNull(),
    detail: jsonb("detail").notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("admin_audit_logs_admin_idx").on(t.adminUserId, t.createdAt),
    index("admin_audit_logs_target_idx").on(t.targetUserId, t.createdAt),
  ],
);

export const userProgress = pgTable("user_progress", {
  userId: uuid("user_id").primaryKey(),
  data: jsonb("data").notNull(),
  dataVersion: integer("data_version").notNull().default(1),
  // server-managed optimistic-concurrency counter — clients must present
  // the revision they based their write on
  revision: integer("revision").notNull().default(1),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  clientUpdatedAt: timestamp("client_updated_at", { withTimezone: true }),
});
