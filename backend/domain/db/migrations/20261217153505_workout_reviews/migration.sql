CREATE TABLE "coaching"."workout_reviews" (
	"activity_id" uuid,
	"athlete_id" uuid,
	"read_at" timestamp with time zone,
	"dismissed_at" timestamp with time zone,
	CONSTRAINT "workout_reviews_pkey" PRIMARY KEY("athlete_id","activity_id")
);
--> statement-breakpoint
ALTER TABLE "coaching"."workout_reviews" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "coaching"."turns" ADD COLUMN "activity_id" uuid;