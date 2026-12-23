CREATE TABLE "sync"."latest_changes" (
	"athlete_id" uuid,
	"part" text,
	"made_at" timestamp with time zone NOT NULL,
	"phone" text NOT NULL,
	CONSTRAINT "latest_changes_pkey" PRIMARY KEY("athlete_id","part")
);
--> statement-breakpoint
ALTER TABLE "sync"."latest_changes" ENABLE ROW LEVEL SECURITY;