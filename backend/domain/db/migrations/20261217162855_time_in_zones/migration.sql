ALTER TABLE "training"."activities" ADD COLUMN "time_in_zones" jsonb;--> statement-breakpoint
DROP INDEX "training"."activities_athlete_unmeasured";--> statement-breakpoint
CREATE INDEX "activities_athlete_unmeasured" ON "training"."activities" ("athlete_id","started_at") WHERE ("measured_at" is null or "time_in_zones" is null) and "provider" is not null;