CREATE TABLE "training"."removed_activities" (
	"id" uuid PRIMARY KEY,
	"athlete_id" uuid NOT NULL,
	"removed_at" timestamp with time zone DEFAULT now() NOT NULL,
	"stored_seq" bigint,
	"provider" text,
	"provider_activity_id" text
);
--> statement-breakpoint
ALTER TABLE "training"."removed_activities" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "training"."update_counters" (
	"athlete_id" uuid PRIMARY KEY,
	"last" bigint DEFAULT 0 NOT NULL
);
--> statement-breakpoint
ALTER TABLE "training"."update_counters" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "training"."activities" ADD COLUMN "stored_seq" bigint;--> statement-breakpoint
ALTER TABLE "providers"."connections" ADD COLUMN "lost_at" timestamp with time zone;--> statement-breakpoint
CREATE INDEX "activities_athlete_stored_seq" ON "training"."activities" ("athlete_id","stored_seq");--> statement-breakpoint
CREATE INDEX "removed_activities_athlete_stored_seq" ON "training"."removed_activities" ("athlete_id","stored_seq");--> statement-breakpoint
CREATE INDEX "removed_activities_athlete_provider_activity" ON "training"."removed_activities" ("athlete_id","provider","provider_activity_id");--> statement-breakpoint
CREATE INDEX "connections_provider_athlete" ON "providers"."connections" ("provider","provider_athlete_id");