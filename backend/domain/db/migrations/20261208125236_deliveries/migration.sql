CREATE TYPE "providers"."delivery_failure" AS ENUM('unreachable', 'no calendar access', 'not connected');--> statement-breakpoint
CREATE TYPE "providers"."delivery_status" AS ENUM('sending', 'sent', 'failed');--> statement-breakpoint
CREATE TABLE "providers"."deliveries" (
	"athlete_id" uuid,
	"provider" "providers"."provider",
	"key" text,
	"date" date NOT NULL,
	"status" "providers"."delivery_status" NOT NULL,
	"failure" "providers"."delivery_failure",
	"event_id" text,
	"content" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "deliveries_pkey" PRIMARY KEY("athlete_id","provider","key")
);
--> statement-breakpoint
ALTER TABLE "providers"."deliveries" ENABLE ROW LEVEL SECURITY;