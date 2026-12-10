ALTER TABLE "coaching"."turns" ADD COLUMN "settled_seq" bigint;--> statement-breakpoint
CREATE INDEX "turns_athlete_settled" ON "coaching"."turns" ("athlete_id","settled_seq");