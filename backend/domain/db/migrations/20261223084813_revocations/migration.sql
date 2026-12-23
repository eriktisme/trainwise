CREATE TABLE "providers"."revocations" (
	"id" uuid PRIMARY KEY,
	"sealed" text NOT NULL,
	"kept_on" date DEFAULT current_date NOT NULL,
	"passes" smallint DEFAULT 0 NOT NULL
);
--> statement-breakpoint
ALTER TABLE "providers"."revocations" ENABLE ROW LEVEL SECURITY;