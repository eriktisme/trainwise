CREATE TYPE "athletes"."threshold_sport" AS ENUM('running', 'cycling');--> statement-breakpoint
CREATE TABLE "athletes"."sport_thresholds" (
	"athlete_id" uuid,
	"sport" "athletes"."threshold_sport",
	"threshold_pace" double precision,
	"threshold_power" integer,
	"threshold_heart_rate" integer,
	"max_heart_rate" integer,
	"pace_zones" jsonb NOT NULL,
	"power_zones" jsonb NOT NULL,
	"heart_rate_zones" jsonb NOT NULL,
	"set_at" timestamp with time zone,
	CONSTRAINT "sport_thresholds_pkey" PRIMARY KEY("athlete_id","sport")
);
--> statement-breakpoint
ALTER TABLE "athletes"."sport_thresholds" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "athletes"."athlete_profiles" ADD COLUMN "resting_heart_rate" integer;--> statement-breakpoint
ALTER TABLE "athletes"."athlete_profiles" ADD COLUMN "thresholds_mirrored_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "athletes"."sport_thresholds" ADD CONSTRAINT "sport_thresholds_athlete_id_athletes_id_fkey" FOREIGN KEY ("athlete_id") REFERENCES "athletes"."athletes"("id");