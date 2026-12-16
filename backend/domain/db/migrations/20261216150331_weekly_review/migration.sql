ALTER TABLE "athletes"."coach_settings" ADD COLUMN "notify_weekly_review" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "planning"."kept_weeks" ADD COLUMN "forecasts" jsonb;