CREATE TABLE "planning"."season_plan_declines" (
	"version_id" uuid PRIMARY KEY,
	"athlete_id" uuid NOT NULL,
	"declined_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "planning"."season_plan_declines" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE INDEX "season_plan_declines_athlete" ON "planning"."season_plan_declines" ("athlete_id");--> statement-breakpoint
ALTER TABLE "planning"."season_plan_declines" ADD CONSTRAINT "season_plan_declines_version" FOREIGN KEY ("version_id","athlete_id") REFERENCES "planning"."season_plan_versions"("id","athlete_id");