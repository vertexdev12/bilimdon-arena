CREATE TABLE "game_words" (
	"id" serial PRIMARY KEY NOT NULL,
	"game" text NOT NULL,
	"word" text NOT NULL,
	"added_by" bigint,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "game_words_uq" ON "game_words" USING btree ("game","word");