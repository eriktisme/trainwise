CREATE TABLE "athletes"."coach_settings" (
	"athlete_id" uuid PRIMARY KEY,
	"notify_proposals" boolean NOT NULL,
	"notify_questions" boolean NOT NULL,
	"daily_reminder" boolean NOT NULL,
	"reminder_at" text NOT NULL,
	"quiet_hours" boolean NOT NULL,
	"quiet_from" text NOT NULL,
	"quiet_until" text NOT NULL,
	"look_at_activities" boolean NOT NULL,
	"prepare_proposals" boolean NOT NULL,
	"proposals_off_at" timestamp with time zone,
	CONSTRAINT "coach_settings_clock_times" CHECK ("reminder_at" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' and "quiet_from" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' and "quiet_until" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$')
);
--> statement-breakpoint
ALTER TABLE "athletes"."coach_settings" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "athletes"."coach_settings" ADD CONSTRAINT "coach_settings_athlete_id_athletes_id_fkey" FOREIGN KEY ("athlete_id") REFERENCES "athletes"."athletes"("id");