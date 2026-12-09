CREATE SCHEMA "coaching";
--> statement-breakpoint
CREATE TYPE "coaching"."outcome" AS ENUM('answered', 'over cap', 'declined', 'failed');--> statement-breakpoint
CREATE TABLE "coaching"."turns" (
	"id" uuid PRIMARY KEY,
	"athlete_id" uuid NOT NULL,
	"conversation_id" uuid NOT NULL,
	"asked_at" timestamp with time zone DEFAULT now() NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"question" text NOT NULL,
	"answer" text DEFAULT '' NOT NULL,
	"outcome" "coaching"."outcome",
	"messages" jsonb DEFAULT '[]' NOT NULL,
	"tool_calls" jsonb DEFAULT '[]' NOT NULL,
	"cost_micros" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
ALTER TABLE "coaching"."turns" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE INDEX "turns_athlete_conversation" ON "coaching"."turns" ("athlete_id","conversation_id","asked_at");--> statement-breakpoint
CREATE INDEX "turns_athlete_asked_at" ON "coaching"."turns" ("athlete_id","asked_at");