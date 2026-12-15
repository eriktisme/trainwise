CREATE TABLE "coaching"."conversations" (
	"id" uuid,
	"athlete_id" uuid,
	"pinned_at" timestamp with time zone,
	"archived_at" timestamp with time zone,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "conversations_pkey" PRIMARY KEY("athlete_id","id")
);
--> statement-breakpoint
ALTER TABLE "coaching"."conversations" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "coaching"."turns" ADD COLUMN "erased_at" timestamp with time zone;