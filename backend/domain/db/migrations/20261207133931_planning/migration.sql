CREATE SCHEMA "planning";
--> statement-breakpoint
CREATE TYPE "planning"."goal_event_sport" AS ENUM('running', 'cycling');--> statement-breakpoint
CREATE TYPE "planning"."priority" AS ENUM('A', 'B', 'C');--> statement-breakpoint
CREATE TABLE "planning"."goal_events" (
	"id" uuid PRIMARY KEY NOT NULL,
	"athlete_id" uuid NOT NULL,
	"name" text NOT NULL,
	"date" date NOT NULL,
	"sport" "planning"."goal_event_sport" NOT NULL,
	"distance_meters" integer NOT NULL,
	"priority" "planning"."priority" NOT NULL,
	"minimum_target_seconds" integer,
	"stretch_target_seconds" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"removed_at" timestamp with time zone,
	CONSTRAINT "goal_events_name_not_blank" CHECK (btrim("planning"."goal_events"."name") <> ''),
	CONSTRAINT "goal_events_distance_positive" CHECK ("planning"."goal_events"."distance_meters" > 0),
	CONSTRAINT "goal_events_minimum_target_positive" CHECK ("planning"."goal_events"."minimum_target_seconds" > 0),
	CONSTRAINT "goal_events_stretch_target_harder" CHECK ("planning"."goal_events"."stretch_target_seconds" > 0 and "planning"."goal_events"."stretch_target_seconds" < coalesce("planning"."goal_events"."minimum_target_seconds", 2147483647))
);
--> statement-breakpoint
ALTER TABLE "planning"."goal_events" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE INDEX "goal_events_athlete_date" ON "planning"."goal_events" USING btree ("athlete_id","date");