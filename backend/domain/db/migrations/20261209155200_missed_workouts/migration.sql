ALTER TYPE "planning"."proposal_answer" ADD VALUE 'withdrawn';--> statement-breakpoint
ALTER TABLE "training"."missed_workouts" ADD COLUMN "reasons" jsonb DEFAULT '[]' NOT NULL;