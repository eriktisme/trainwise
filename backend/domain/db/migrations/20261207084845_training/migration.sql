CREATE SCHEMA "training";
--> statement-breakpoint
CREATE TYPE "training"."sport" AS ENUM('running', 'cycling', 'strength', 'mobility');--> statement-breakpoint
CREATE TABLE "training"."activities" (
	"id" uuid PRIMARY KEY NOT NULL,
	"athlete_id" uuid NOT NULL,
	"sport" "training"."sport" NOT NULL,
	"name" text NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"duration_seconds" integer NOT NULL,
	"distance_meters" integer,
	"average_heart_rate" integer,
	"average_power" integer,
	"training_load" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "activities_duration_positive" CHECK ("training"."activities"."duration_seconds" > 0),
	CONSTRAINT "activities_training_load_not_negative" CHECK ("training"."activities"."training_load" >= 0)
);
--> statement-breakpoint
ALTER TABLE "training"."activities" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE INDEX "activities_athlete_started_at" ON "training"."activities" USING btree ("athlete_id","started_at");