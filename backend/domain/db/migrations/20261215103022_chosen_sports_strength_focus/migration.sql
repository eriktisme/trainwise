ALTER TABLE "athletes"."chosen_sports" ADD COLUMN "strength_focus" text DEFAULT 'lower body' NOT NULL;--> statement-breakpoint
ALTER TABLE "athletes"."chosen_sports" ADD CONSTRAINT "chosen_sports_strength_focus" CHECK ("strength_focus" in ('lower body', 'full body'));--> statement-breakpoint
-- The app changes the Strength Focus with the Chosen Sports, so its column is updated as theirs is.
GRANT UPDATE (strength_focus) ON athletes.chosen_sports TO trainwise_api;
