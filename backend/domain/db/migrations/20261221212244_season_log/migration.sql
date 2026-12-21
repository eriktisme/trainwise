CREATE SCHEMA "season_log";
--> statement-breakpoint
CREATE TABLE "season_log"."subscribers" (
	"email" text PRIMARY KEY,
	"subscribed_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "season_log"."subscribers" ENABLE ROW LEVEL SECURITY;