ALTER TABLE "providers"."connections" ADD COLUMN "delivery_lease" uuid;--> statement-breakpoint
ALTER TABLE "providers"."connections" ADD COLUMN "delivery_lease_until" timestamp with time zone;