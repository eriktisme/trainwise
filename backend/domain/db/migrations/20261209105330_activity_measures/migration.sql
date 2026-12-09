CREATE TABLE "training"."perceived_efforts" (
	"activity_id" uuid,
	"athlete_id" uuid,
	"effort" smallint NOT NULL,
	"rated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "perceived_efforts_pkey" PRIMARY KEY("athlete_id","activity_id"),
	CONSTRAINT "perceived_efforts_effort_in_range" CHECK ("effort" between 1 and 10)
);
--> statement-breakpoint
ALTER TABLE "training"."perceived_efforts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "training"."activities" ADD COLUMN "elevation_gain_meters" integer;--> statement-breakpoint
ALTER TABLE "training"."activities" ADD COLUMN "device_name" text;--> statement-breakpoint
ALTER TABLE "training"."activities" ADD COLUMN "best_20_minute_power" integer;--> statement-breakpoint
ALTER TABLE "training"."activities" ADD COLUMN "pace_by_heart_rate" jsonb;--> statement-breakpoint
ALTER TABLE "training"."activities" ADD COLUMN "measured_at" timestamp with time zone;--> statement-breakpoint
CREATE INDEX "activities_athlete_unmeasured" ON "training"."activities" ("athlete_id","started_at") WHERE "measured_at" is null and "provider" is not null;