CREATE TABLE "providers"."hevy_exercises" (
	"athlete_id" uuid,
	"exercise_template_id" text,
	"title" text NOT NULL,
	"type" text NOT NULL,
	"primary_muscle_group" text NOT NULL,
	"secondary_muscle_groups" text[] NOT NULL,
	"equipment" text NOT NULL,
	"is_custom" boolean NOT NULL,
	"fetched_at" timestamp with time zone NOT NULL,
	CONSTRAINT "hevy_exercises_pkey" PRIMARY KEY("athlete_id","exercise_template_id")
);
--> statement-breakpoint
ALTER TABLE "providers"."hevy_exercises" ENABLE ROW LEVEL SECURITY;