ALTER TABLE "athletes"."athlete_profiles" ADD COLUMN "weight_kilograms" double precision;--> statement-breakpoint
ALTER TABLE "planning"."goal_events" ADD COLUMN "climbing_meters" integer;--> statement-breakpoint
ALTER TABLE "training"."activities" ADD COLUMN "race" boolean;--> statement-breakpoint
ALTER TABLE "planning"."goal_events" ADD CONSTRAINT "goal_events_climbing_not_negative" CHECK ("climbing_meters" >= 0);