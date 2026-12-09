CREATE TABLE "planning"."threshold_proposal_answers" (
	"proposal_id" uuid PRIMARY KEY,
	"athlete_id" uuid NOT NULL,
	"sport" text NOT NULL,
	"measure" text NOT NULL,
	"current" double precision NOT NULL,
	"proposed" double precision NOT NULL,
	"evidence_through" date NOT NULL,
	"answer" "planning"."proposal_answer" NOT NULL,
	"engine_version" text NOT NULL,
	"engine_input" jsonb NOT NULL,
	"answered_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "planning"."threshold_proposal_answers" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE INDEX "threshold_proposal_answers_athlete" ON "planning"."threshold_proposal_answers" ("athlete_id","sport","measure");