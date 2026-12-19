CREATE TABLE "planning"."exercise_changes" (
	"athlete_id" uuid,
	"workout_id" uuid,
	"date" date NOT NULL,
	"base" text NOT NULL,
	"edits" jsonb NOT NULL,
	"changed" jsonb NOT NULL,
	"training_load" double precision NOT NULL,
	"changed_at" timestamp with time zone NOT NULL,
	CONSTRAINT "exercise_changes_pkey" PRIMARY KEY("athlete_id","workout_id")
);
--> statement-breakpoint
ALTER TABLE "planning"."exercise_changes" ENABLE ROW LEVEL SECURITY;