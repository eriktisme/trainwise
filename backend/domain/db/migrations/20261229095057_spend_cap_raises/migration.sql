CREATE TABLE "coaching"."spend_cap_raises" (
	"athlete_id" uuid,
	"month" date,
	"cap_micros" integer,
	"raised_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "spend_cap_raises_pkey" PRIMARY KEY("athlete_id","month","cap_micros"),
	CONSTRAINT "spend_cap_raises_cap" CHECK ("cap_micros" > 10000000 and "cap_micros" <= 15000000)
);
--> statement-breakpoint
ALTER TABLE "coaching"."spend_cap_raises" ENABLE ROW LEVEL SECURITY;