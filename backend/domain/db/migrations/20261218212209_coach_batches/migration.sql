CREATE TABLE "coaching"."batches" (
	"id" text PRIMARY KEY,
	"athlete_id" uuid NOT NULL,
	"turn_id" uuid NOT NULL,
	"call" integer NOT NULL,
	"attempt" integer NOT NULL,
	"sent_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "coaching"."batches" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE UNIQUE INDEX "batches_turn_call" ON "coaching"."batches" ("turn_id","call","attempt");--> statement-breakpoint
CREATE INDEX "batches_athlete" ON "coaching"."batches" ("athlete_id");