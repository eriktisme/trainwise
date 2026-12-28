CREATE TABLE "athletes"."entitlements" (
	"athlete_id" uuid PRIMARY KEY,
	"active" boolean DEFAULT false NOT NULL,
	"ends_at" timestamp with time zone,
	"kind" text,
	"product_id" text,
	"store" text,
	"renews" boolean DEFAULT false NOT NULL,
	"had_trial" boolean DEFAULT false NOT NULL,
	"read_at" timestamp with time zone,
	CONSTRAINT "entitlements_kind" CHECK ("kind" in ('trial', 'paid', 'grace period', 'granted')),
	CONSTRAINT "entitlements_store" CHECK ("store" in ('app store', 'play store', 'other'))
);
--> statement-breakpoint
ALTER TABLE "athletes"."entitlements" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "athletes"."entitlements" ADD CONSTRAINT "entitlements_athlete_id_athletes_id_fkey" FOREIGN KEY ("athlete_id") REFERENCES "athletes"."athletes"("id");