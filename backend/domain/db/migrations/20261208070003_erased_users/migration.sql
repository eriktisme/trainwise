CREATE TABLE "athletes"."erased_users" (
	"user_id" text PRIMARY KEY,
	"erased_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "athletes"."erased_users" ENABLE ROW LEVEL SECURITY;