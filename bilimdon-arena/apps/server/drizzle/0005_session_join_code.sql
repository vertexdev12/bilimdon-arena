ALTER TABLE "game_sessions" ADD COLUMN "join_code" text;--> statement-breakpoint
CREATE INDEX "game_sessions_join_code_idx" ON "game_sessions" USING btree ("join_code");