CREATE TABLE "coaching"."batches" (
	"athlete_id" uuid NOT NULL,
	"turn_id" uuid,
	"call" integer,
	"attempt" integer,
	"id" text UNIQUE,
	"sent_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "batches_pkey" PRIMARY KEY("turn_id","call","attempt")
);
--> statement-breakpoint
ALTER TABLE "coaching"."batches" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "coaching"."lost_sends" (
	"custom_id" text PRIMARY KEY,
	"athlete_id" uuid NOT NULL,
	"sent_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "coaching"."lost_sends" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE INDEX "batches_athlete" ON "coaching"."batches" ("athlete_id");