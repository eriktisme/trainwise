ALTER TABLE "athletes"."athlete_profiles" ADD COLUMN "tracking_answered_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "athletes"."athlete_profiles" ADD COLUMN "tracking_wording" smallint;--> statement-breakpoint
ALTER TABLE "athletes"."athlete_profiles" ADD COLUMN "health_data_agreed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "athletes"."athlete_profiles" ADD COLUMN "health_data_wording" smallint;--> statement-breakpoint
ALTER TABLE "athletes"."athlete_profiles" ADD COLUMN "coach_agreed" boolean;--> statement-breakpoint
ALTER TABLE "athletes"."athlete_profiles" ADD COLUMN "coach_answered_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "athletes"."athlete_profiles" ADD COLUMN "coach_wording" smallint;--> statement-breakpoint
-- athletes/README.md, "Consents": the iPhone's tracking setting kept until now is not the Athlete's answer, so it counts as none.
UPDATE "athletes"."athlete_profiles" SET "tracking_choice" = NULL WHERE "tracking_answered_at" IS NULL;
