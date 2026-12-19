CREATE TABLE "planning"."exercise_marks" (
	"athlete_id" uuid,
	"hevy_template_id" text,
	"mark" text NOT NULL,
	"title" text NOT NULL,
	"type" text NOT NULL,
	"primary_muscle_group" text NOT NULL,
	"equipment" text NOT NULL,
	"marked_at" timestamp with time zone NOT NULL,
	"in_use" boolean DEFAULT true NOT NULL,
	CONSTRAINT "exercise_marks_pkey" PRIMARY KEY("athlete_id","hevy_template_id")
);
--> statement-breakpoint
ALTER TABLE "planning"."exercise_marks" ENABLE ROW LEVEL SECURITY;