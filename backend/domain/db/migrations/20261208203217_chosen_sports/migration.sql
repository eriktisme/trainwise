CREATE TABLE "athletes"."chosen_sports" (
	"athlete_id" uuid PRIMARY KEY,
	"sports" jsonb NOT NULL
);
--> statement-breakpoint
ALTER TABLE "athletes"."chosen_sports" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "athletes"."chosen_sports" ADD CONSTRAINT "chosen_sports_athlete_id_athletes_id_fkey" FOREIGN KEY ("athlete_id") REFERENCES "athletes"."athletes"("id");