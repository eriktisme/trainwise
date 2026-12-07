CREATE TABLE "planning"."season_plan_approvals" (
	"version_id" uuid PRIMARY KEY,
	"athlete_id" uuid NOT NULL,
	"approved_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "planning"."season_plan_approvals" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "planning"."season_plan_versions" (
	"id" uuid PRIMARY KEY,
	"athlete_id" uuid NOT NULL,
	"based_on_id" uuid,
	"engine_version" text NOT NULL,
	"engine_input" jsonb NOT NULL,
	"plan" jsonb NOT NULL,
	"drafted_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "season_plan_versions_id_athlete" UNIQUE("id","athlete_id")
);
--> statement-breakpoint
ALTER TABLE "planning"."season_plan_versions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE INDEX "season_plan_approvals_athlete_approved_at" ON "planning"."season_plan_approvals" ("athlete_id","approved_at");--> statement-breakpoint
CREATE INDEX "season_plan_versions_athlete_drafted_at" ON "planning"."season_plan_versions" ("athlete_id","drafted_at");--> statement-breakpoint
ALTER TABLE "planning"."season_plan_approvals" ADD CONSTRAINT "season_plan_approvals_version" FOREIGN KEY ("version_id","athlete_id") REFERENCES "planning"."season_plan_versions"("id","athlete_id");