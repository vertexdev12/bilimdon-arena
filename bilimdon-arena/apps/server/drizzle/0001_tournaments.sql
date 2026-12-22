ALTER TABLE "tournament_entries" ADD COLUMN "time_ms" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "tournament_entries" ADD COLUMN "played" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "tournament_entries" ADD COLUMN "charge_id" text;--> statement-breakpoint
ALTER TABLE "tournament_entries" ADD COLUMN "place" integer;--> statement-breakpoint
ALTER TABLE "tournaments" ADD COLUMN "entry_fee_stars" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "tournaments" ADD COLUMN "seed" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "tournaments" ADD COLUMN "finished_at" timestamp with time zone;