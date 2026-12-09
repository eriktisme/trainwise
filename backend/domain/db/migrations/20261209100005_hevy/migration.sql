ALTER TYPE "providers"."provider" ADD VALUE 'hevy';--> statement-breakpoint
ALTER TYPE "providers"."delivery_failure" ADD VALUE 'routine limit';--> statement-breakpoint
CREATE TABLE "providers"."hevy_routines" (
	"athlete_id" uuid,
	"slot" smallint,
	"routine_id" text NOT NULL,
	"folder_id" bigint NOT NULL,
	"content" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "hevy_routines_pkey" PRIMARY KEY("athlete_id","slot")
);
--> statement-breakpoint
ALTER TABLE "providers"."hevy_routines" ENABLE ROW LEVEL SECURITY;