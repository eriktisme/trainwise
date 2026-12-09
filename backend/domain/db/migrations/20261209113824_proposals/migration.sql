CREATE TYPE "planning"."proposal_answer" AS ENUM('approved', 'declined');--> statement-breakpoint
CREATE TABLE "planning"."proposal_answers" (
	"proposal_id" uuid PRIMARY KEY,
	"athlete_id" uuid NOT NULL,
	"answer" "planning"."proposal_answer" NOT NULL,
	"version_id" uuid,
	"answered_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "proposal_answers_version_when_approved" CHECK (("answer" = 'approved') = ("version_id" is not null))
);
--> statement-breakpoint
ALTER TABLE "planning"."proposal_answers" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "planning"."proposals" (
	"id" uuid PRIMARY KEY,
	"athlete_id" uuid NOT NULL,
	"drafted_against_id" uuid NOT NULL,
	"engine_version" text NOT NULL,
	"engine_input" jsonb NOT NULL,
	"changes" jsonb NOT NULL,
	"reasons" jsonb NOT NULL,
	"drafted_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "proposals_id_athlete" UNIQUE("id","athlete_id")
);
--> statement-breakpoint
ALTER TABLE "planning"."proposals" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE INDEX "proposals_athlete_drafted_at" ON "planning"."proposals" ("athlete_id","drafted_at");--> statement-breakpoint
ALTER TABLE "planning"."proposal_answers" ADD CONSTRAINT "proposal_answers_proposal" FOREIGN KEY ("proposal_id","athlete_id") REFERENCES "planning"."proposals"("id","athlete_id");--> statement-breakpoint
ALTER TABLE "planning"."proposal_answers" ADD CONSTRAINT "proposal_answers_version" FOREIGN KEY ("version_id","athlete_id") REFERENCES "planning"."season_plan_versions"("id","athlete_id");--> statement-breakpoint
ALTER TABLE "planning"."proposals" ADD CONSTRAINT "proposals_drafted_against" FOREIGN KEY ("drafted_against_id","athlete_id") REFERENCES "planning"."season_plan_versions"("id","athlete_id");