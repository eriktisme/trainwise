CREATE SCHEMA "wellness";
--> statement-breakpoint
CREATE TYPE "wellness"."measure" AS ENUM('sleep duration', 'sleep score', 'sleep quality', 'resting heart rate', 'hrv rmssd', 'hrv sdnn');--> statement-breakpoint
CREATE TABLE "wellness"."fetches" (
	"athlete_id" uuid,
	"provider" text,
	"fetched_at" timestamp with time zone NOT NULL,
	CONSTRAINT "fetches_pkey" PRIMARY KEY("athlete_id","provider")
);
--> statement-breakpoint
ALTER TABLE "wellness"."fetches" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "wellness"."measures" (
	"athlete_id" uuid,
	"provider" text,
	"account" text NOT NULL,
	"day" date,
	"measure" "wellness"."measure",
	"value" double precision NOT NULL,
	"unit" text NOT NULL,
	"plausible" boolean NOT NULL,
	"changed_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "measures_pkey" PRIMARY KEY("athlete_id","provider","day","measure")
);
--> statement-breakpoint
ALTER TABLE "wellness"."measures" ENABLE ROW LEVEL SECURITY;