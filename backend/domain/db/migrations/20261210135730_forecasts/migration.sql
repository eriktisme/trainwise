CREATE TABLE "planning"."forecasts" (
	"athlete_id" uuid,
	"goal_event_id" uuid,
	"day" date,
	"engine_version" text NOT NULL,
	"engine_input" jsonb NOT NULL,
	"season_plan_version_id" uuid,
	"forecast" jsonb NOT NULL,
	"worked_out_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "forecasts_pkey" PRIMARY KEY("athlete_id","goal_event_id","day")
);
--> statement-breakpoint
ALTER TABLE "planning"."forecasts" ENABLE ROW LEVEL SECURITY;