CREATE TABLE "wellness"."check_ins" (
	"athlete_id" uuid,
	"day" date,
	"questions" jsonb NOT NULL,
	"doubts" jsonb NOT NULL,
	"answers" jsonb DEFAULT '[]' NOT NULL,
	"pain_id" uuid,
	"engine_version" text NOT NULL,
	"decided_at" timestamp with time zone NOT NULL,
	"answered_at" timestamp with time zone,
	CONSTRAINT "check_ins_pkey" PRIMARY KEY("athlete_id","day")
);
--> statement-breakpoint
ALTER TABLE "wellness"."check_ins" ENABLE ROW LEVEL SECURITY;