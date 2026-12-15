CREATE TYPE "planning"."course_type" AS ENUM('flat', 'rolling', 'hilly', 'mountainous');--> statement-breakpoint
ALTER TABLE "planning"."goal_events" ADD COLUMN "course_type" "planning"."course_type";