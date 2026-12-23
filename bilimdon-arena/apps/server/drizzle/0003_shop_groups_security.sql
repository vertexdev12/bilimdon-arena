ALTER TABLE "daily_progress" ADD COLUMN "word_hints" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "groups" ADD COLUMN "paid_until" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "groups" ADD COLUMN "is_free" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "equipped_badge" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "skins" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
CREATE INDEX "game_sessions_creator_idx" ON "game_sessions" USING btree ("created_by","status");--> statement-breakpoint
CREATE INDEX "session_players_user_idx" ON "session_players" USING btree ("user_id");