CREATE TYPE "athletes"."interruption_type" AS ENUM('holiday', 'travel', 'illness', 'injury', 'surgery');--> statement-breakpoint
CREATE TYPE "athletes"."restriction" AS ENUM('no-training', 'no-running', 'easy-only', 'easy-cycling-only');--> statement-breakpoint
CREATE TABLE "athletes"."availabilities" (
	"athlete_id" uuid PRIMARY KEY NOT NULL,
	"minutes_per_week" integer NOT NULL,
	"preferred_days" jsonb NOT NULL,
	"double_days" jsonb NOT NULL,
	"gym_access" boolean NOT NULL,
	CONSTRAINT "availabilities_minutes_per_week" CHECK ("athletes"."availabilities"."minutes_per_week" between 30 and 2400 and "athletes"."availabilities"."minutes_per_week" % 30 = 0)
);
--> statement-breakpoint
ALTER TABLE "athletes"."availabilities" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
-- interruptions_medical_only's list mirrors MEDICAL_TYPES in domain/contexts/athletes/domain/interruption.ts.
CREATE TABLE "athletes"."interruptions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"athlete_id" uuid NOT NULL,
	"type" "athletes"."interruption_type" NOT NULL,
	"starts_on" date NOT NULL,
	"ends_on" date,
	"restriction" "athletes"."restriction",
	CONSTRAINT "interruptions_ends_after_start" CHECK ("athletes"."interruptions"."ends_on" >= "athletes"."interruptions"."starts_on"),
	CONSTRAINT "interruptions_medical_only" CHECK ("athletes"."interruptions"."type" in ('illness', 'injury', 'surgery') or ("athletes"."interruptions"."restriction" is null and "athletes"."interruptions"."ends_on" is not null))
);
--> statement-breakpoint
ALTER TABLE "athletes"."interruptions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "athletes"."availabilities" ADD CONSTRAINT "availabilities_athlete_id_athletes_id_fk" FOREIGN KEY ("athlete_id") REFERENCES "athletes"."athletes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "athletes"."interruptions" ADD CONSTRAINT "interruptions_athlete_id_athletes_id_fk" FOREIGN KEY ("athlete_id") REFERENCES "athletes"."athletes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "interruptions_athlete_starts_on" ON "athletes"."interruptions" USING btree ("athlete_id","starts_on");