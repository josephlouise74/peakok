CREATE TABLE "game_sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"client_session_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"game_mode" text NOT NULL,
	"deck_id" text,
	"variant" text DEFAULT 'deck' NOT NULL,
	"status" text NOT NULL,
	"config" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"result" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"score" integer,
	"answered_count" integer DEFAULT 0 NOT NULL,
	"correct_count" integer DEFAULT 0 NOT NULL,
	"best_combo" integer,
	"questions_total" integer,
	"lives_remaining" integer,
	"duration_ms" integer,
	"started_at" timestamp with time zone NOT NULL,
	"ended_at" timestamp with time zone,
	"app_version" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "session_item_feedback" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"session_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"client_feedback_id" uuid NOT NULL,
	"feedback_kind" text NOT NULL,
	"item_id" text NOT NULL,
	"item_label" text NOT NULL,
	"origin_deck_id" text,
	"question_kind" text,
	"question_index" integer NOT NULL,
	"chosen" text,
	"correct_answer" text,
	"response_ms" integer,
	"occurred_at" timestamp with time zone NOT NULL,
	"snapshot" jsonb DEFAULT '{}'::jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "user_progress" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"data" jsonb NOT NULL,
	"data_version" integer DEFAULT 1 NOT NULL,
	"revision" integer DEFAULT 1 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"client_updated_at" timestamp with time zone
);
--> statement-breakpoint
CREATE UNIQUE INDEX "game_sessions_user_client_uq" ON "game_sessions" USING btree ("user_id","client_session_id");--> statement-breakpoint
CREATE UNIQUE INDEX "game_sessions_id_user_uq" ON "game_sessions" USING btree ("id","user_id");--> statement-breakpoint
CREATE INDEX "game_sessions_user_started_idx" ON "game_sessions" USING btree ("user_id","started_at");--> statement-breakpoint
CREATE INDEX "game_sessions_user_mode_idx" ON "game_sessions" USING btree ("user_id","game_mode","started_at");--> statement-breakpoint
CREATE INDEX "game_sessions_user_deck_idx" ON "game_sessions" USING btree ("user_id","deck_id","started_at");--> statement-breakpoint
CREATE UNIQUE INDEX "session_item_feedback_session_client_uq" ON "session_item_feedback" USING btree ("session_id","client_feedback_id");--> statement-breakpoint
CREATE INDEX "session_item_feedback_user_item_idx" ON "session_item_feedback" USING btree ("user_id","item_id");--> statement-breakpoint
CREATE INDEX "session_item_feedback_user_occurred_idx" ON "session_item_feedback" USING btree ("user_id","occurred_at");--> statement-breakpoint
CREATE INDEX "session_item_feedback_session_idx" ON "session_item_feedback" USING btree ("session_id");