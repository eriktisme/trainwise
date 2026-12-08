CREATE TABLE "providers"."delivery_leases" (
	"athlete_id" uuid,
	"provider" "providers"."provider",
	"lease" uuid,
	"connected_at" timestamp with time zone NOT NULL,
	"until" timestamp with time zone,
	CONSTRAINT "delivery_leases_pkey" PRIMARY KEY("athlete_id","provider")
);
--> statement-breakpoint
ALTER TABLE "providers"."delivery_leases" ENABLE ROW LEVEL SECURITY;