CREATE TABLE "planning"."forecasts" (
	"athlete_id" uuid,
	"goal_event_id" uuid,
	"week_of" date,
	"day" date NOT NULL,
	"engine_version" text NOT NULL,
	"engine_input" jsonb NOT NULL,
	"season_plan_version_id" uuid,
	"forecast" jsonb NOT NULL,
	"worked_out_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "forecasts_pkey" PRIMARY KEY("athlete_id","goal_event_id","week_of"),
	CONSTRAINT "forecasts_day_in_week" CHECK (date_trunc('week', "day"::timestamp)::date = "week_of")
);
--> statement-breakpoint
ALTER TABLE "planning"."forecasts" ENABLE ROW LEVEL SECURITY;