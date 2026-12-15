ALTER TABLE "providers"."connections" ADD COLUMN "sealed_refresh_token" text;--> statement-breakpoint
ALTER TABLE "providers"."connections" ADD COLUMN "expires_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "providers"."connections" ADD COLUMN "refreshing_until" timestamp with time zone;--> statement-breakpoint
-- Hevy now connects through OAuth: a Connection made with a pasted API key is lost, so its Athlete connects again, and its key is forgotten.
UPDATE "providers"."connections" SET "lost_at" = coalesce("lost_at", now()), "sealed_access_token" = '' WHERE "provider" = 'hevy' AND "scope" = 'api key';
