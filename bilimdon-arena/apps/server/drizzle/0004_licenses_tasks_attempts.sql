CREATE TABLE "channel_task_claims" (
	"task_id" integer NOT NULL,
	"user_id" bigint NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "channel_task_claims_task_id_user_id_pk" PRIMARY KEY("task_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "channel_tasks" (
	"id" serial PRIMARY KEY NOT NULL,
	"chat_id" bigint NOT NULL,
	"title" text NOT NULL,
	"url" text NOT NULL,
	"reward_coins" integer DEFAULT 50 NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "group_licenses" (
	"id" serial PRIMARY KEY NOT NULL,
	"owner_id" bigint NOT NULL,
	"group_id" bigint,
	"plan" text NOT NULL,
	"paid_until" timestamp with time zone,
	"paid_day" date,
	"auto_renew" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "group_licenses_group_id_unique" UNIQUE("group_id")
);
--> statement-breakpoint
CREATE TABLE "star_prizes" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" bigint NOT NULL,
	"tournament_id" integer NOT NULL,
	"place" integer NOT NULL,
	"stars" integer NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"paid_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "groups" ADD COLUMN "added_by" bigint;--> statement-breakpoint
ALTER TABLE "tournament_entries" ADD COLUMN "attempts" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "tournament_entries" ADD COLUMN "allowed_attempts" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "tournament_entries" ADD COLUMN "charge_ids" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "tournaments" ADD COLUMN "max_attempts" integer DEFAULT 5 NOT NULL;--> statement-breakpoint
ALTER TABLE "channel_task_claims" ADD CONSTRAINT "channel_task_claims_task_id_channel_tasks_id_fk" FOREIGN KEY ("task_id") REFERENCES "public"."channel_tasks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "channel_task_claims" ADD CONSTRAINT "channel_task_claims_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "group_licenses" ADD CONSTRAINT "group_licenses_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "star_prizes" ADD CONSTRAINT "star_prizes_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "star_prizes" ADD CONSTRAINT "star_prizes_tournament_id_tournaments_id_fk" FOREIGN KEY ("tournament_id") REFERENCES "public"."tournaments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "group_licenses_owner_idx" ON "group_licenses" USING btree ("owner_id");--> statement-breakpoint
CREATE UNIQUE INDEX "star_prizes_uq" ON "star_prizes" USING btree ("tournament_id","user_id");--> statement-breakpoint
UPDATE "tournament_entries" SET "attempts" = 1 WHERE "played" = true;--> statement-breakpoint
UPDATE "tournament_entries" SET "charge_ids" = jsonb_build_array("charge_id") WHERE "charge_id" IS NOT NULL;
