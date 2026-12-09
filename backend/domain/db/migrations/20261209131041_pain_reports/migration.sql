CREATE TYPE "planning"."pain_area" AS ENUM('foot-ankle', 'shin-calf', 'knee', 'thigh', 'hip', 'back', 'upper-body', 'chest');--> statement-breakpoint
CREATE TYPE "planning"."pain_severity" AS ENUM('mild', 'moderate', 'severe');--> statement-breakpoint
CREATE TABLE "planning"."pain_reports" (
	"id" uuid PRIMARY KEY,
	"athlete_id" uuid NOT NULL,
	"reported_on" date NOT NULL,
	"area" "planning"."pain_area" NOT NULL,
	"severity" "planning"."pain_severity" NOT NULL,
	"changes_movement" boolean NOT NULL,
	"reported_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "planning"."pain_reports" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE INDEX "pain_reports_athlete_reported_on" ON "planning"."pain_reports" ("athlete_id","reported_on");