CREATE TABLE "coaching"."insights" (
	"id" uuid PRIMARY KEY,
	"athlete_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"subject" text NOT NULL,
	"reason" jsonb NOT NULL,
	"suggests_kind" text,
	"suggests_id" uuid,
	"raised_on" date NOT NULL,
	"passed_on" date,
	CONSTRAINT "insights_suggests_whole" CHECK (("suggests_kind" is null) = ("suggests_id" is null))
);
--> statement-breakpoint
ALTER TABLE "coaching"."insights" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE UNIQUE INDEX "insights_open" ON "coaching"."insights" ("athlete_id","kind","subject") WHERE "passed_on" is null;--> statement-breakpoint
CREATE INDEX "insights_athlete_passed" ON "coaching"."insights" ("athlete_id","passed_on");