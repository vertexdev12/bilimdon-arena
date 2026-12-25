CREATE TABLE "word_misses" (
	"game" text NOT NULL,
	"word" text NOT NULL,
	"count" integer DEFAULT 1 NOT NULL,
	"last_chat_id" bigint,
	"last_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "word_misses_game_word_pk" PRIMARY KEY("game","word")
);
--> statement-breakpoint
CREATE INDEX "word_misses_count_idx" ON "word_misses" USING btree ("game","count");