CREATE TYPE "providers"."import_status" AS ENUM('running', 'done', 'failed');--> statement-breakpoint
CREATE TABLE "providers"."imports" (
	"athlete_id" uuid,
	"provider" "providers"."provider",
	"connected_at" timestamp with time zone NOT NULL,
	"status" "providers"."import_status" NOT NULL,
	"activities" integer DEFAULT 0 NOT NULL,
	"pages" integer DEFAULT 0 NOT NULL,
	"advanced_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone,
	CONSTRAINT "imports_pkey" PRIMARY KEY("athlete_id","provider")
);
--> statement-breakpoint
ALTER TABLE "providers"."imports" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "training"."activities" ADD COLUMN "provider" text;--> statement-breakpoint
ALTER TABLE "training"."activities" ADD COLUMN "provider_activity_id" text;--> statement-breakpoint
CREATE UNIQUE INDEX "activities_athlete_provider_activity" ON "training"."activities" ("athlete_id","provider","provider_activity_id");--> statement-breakpoint
ALTER TABLE "training"."activities" ADD CONSTRAINT "activities_provider_with_its_id" CHECK (("provider" is null) = ("provider_activity_id" is null));