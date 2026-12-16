CREATE TABLE "planning"."kept_weeks" (
	"athlete_id" uuid,
	"week_of" date,
	"kept" boolean NOT NULL,
	"planned_load" double precision NOT NULL,
	"done_load" double precision NOT NULL,
	"judged_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "kept_weeks_pkey" PRIMARY KEY("athlete_id","week_of"),
	CONSTRAINT "kept_weeks_monday" CHECK (date_trunc('week', "week_of"::timestamp)::date = "week_of")
);
--> statement-breakpoint
ALTER TABLE "planning"."kept_weeks" ENABLE ROW LEVEL SECURITY;