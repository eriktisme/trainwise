CREATE TABLE "wellness"."readiness" (
	"athlete_id" uuid,
	"day" date,
	"engine_version" text NOT NULL,
	"engine_input" jsonb NOT NULL,
	"engine_input_hash" text NOT NULL,
	"readiness" jsonb NOT NULL,
	"worked_out_at" timestamp with time zone NOT NULL,
	CONSTRAINT "readiness_pkey" PRIMARY KEY("athlete_id","day")
);
--> statement-breakpoint
ALTER TABLE "wellness"."readiness" ENABLE ROW LEVEL SECURITY;