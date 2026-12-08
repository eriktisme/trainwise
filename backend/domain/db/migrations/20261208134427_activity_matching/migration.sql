CREATE TYPE "training"."match_status" AS ENUM('matched', 'unmatched', 'replaced', 'extra', 'not-training');--> statement-breakpoint
CREATE TABLE "training"."activity_matches" (
	"activity_id" uuid PRIMARY KEY,
	"athlete_id" uuid NOT NULL,
	"status" "training"."match_status" NOT NULL,
	"workout_id" uuid,
	"workout_date" date,
	"comparison" jsonb,
	"matched_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "activity_matches_workout_with_status" CHECK (("workout_id" is not null) = ("status" in ('matched', 'replaced')))
);
--> statement-breakpoint
ALTER TABLE "training"."activity_matches" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "training"."missed_workouts" (
	"workout_id" uuid PRIMARY KEY,
	"athlete_id" uuid NOT NULL,
	"date" date NOT NULL,
	"sport" "training"."sport" NOT NULL,
	"marked_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "training"."missed_workouts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "training"."activities" ADD COLUMN "started_on" date;--> statement-breakpoint
ALTER TABLE "training"."activities" ADD COLUMN "intervals" jsonb;--> statement-breakpoint
CREATE INDEX "activity_matches_athlete_workout" ON "training"."activity_matches" ("athlete_id","workout_id");--> statement-breakpoint
CREATE INDEX "activity_matches_athlete_workout_date" ON "training"."activity_matches" ("athlete_id","workout_date");--> statement-breakpoint
CREATE INDEX "missed_workouts_athlete_date" ON "training"."missed_workouts" ("athlete_id","date");