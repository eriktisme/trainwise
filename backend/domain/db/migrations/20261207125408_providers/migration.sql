CREATE SCHEMA "providers";
--> statement-breakpoint
CREATE TYPE "providers"."provider" AS ENUM('intervals.icu');--> statement-breakpoint
CREATE TABLE "providers"."connections" (
	"athlete_id" uuid NOT NULL,
	"provider" "providers"."provider" NOT NULL,
	"provider_athlete_id" text NOT NULL,
	"scope" text NOT NULL,
	"sealed_access_token" text NOT NULL,
	"connected_at" timestamp with time zone NOT NULL,
	CONSTRAINT "connections_athlete_id_provider_pk" PRIMARY KEY("athlete_id","provider")
);
--> statement-breakpoint
ALTER TABLE "providers"."connections" ENABLE ROW LEVEL SECURITY;