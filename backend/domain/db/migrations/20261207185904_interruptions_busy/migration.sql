ALTER TYPE "athletes"."interruption_type" ADD VALUE 'busy' BEFORE 'illness';--> statement-breakpoint
ALTER TABLE "athletes"."interruptions" ADD COLUMN "ease_back" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "athletes"."interruptions" ADD CONSTRAINT "interruptions_ease_back_busy" CHECK ("type"::text = 'busy' or not "ease_back");