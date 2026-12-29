CREATE TABLE "athletes"."account_history" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"athlete_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"happened_at" timestamp with time zone,
	"recorded_at" timestamp with time zone DEFAULT now() NOT NULL,
	"provider" text,
	"failure" text,
	"delivery_date" date,
	CONSTRAINT "account_history_kind" CHECK ("kind" in ('signed in', 'connection made', 'connection lost', 'connection removed', 'subscription started', 'subscription renewed', 'subscription plan changed', 'subscription renewal off', 'subscription renewal on', 'subscription ended', 'delivery sent', 'delivery failed')),
	CONSTRAINT "account_history_provider" CHECK (case when "kind" like 'connection %' or "kind" like 'delivery %' then "provider" is not null and "provider" in ('intervals.icu', 'hevy') else "provider" is null end),
	CONSTRAINT "account_history_failure" CHECK (case when "kind" = 'delivery failed' then "failure" is not null and "failure" in ('unreachable', 'no calendar access', 'not connected', 'routine limit') else "failure" is null end),
	CONSTRAINT "account_history_delivery_date" CHECK (("kind" like 'delivery %') = ("delivery_date" is not null)),
	CONSTRAINT "account_history_happened" CHECK ("happened_at" is not null or "kind" like 'subscription %')
);
--> statement-breakpoint
ALTER TABLE "athletes"."account_history" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "athletes"."entitlements" ADD COLUMN "store_period_ends_at" timestamp with time zone;--> statement-breakpoint
CREATE INDEX "account_history_of_athlete" ON "athletes"."account_history" ("athlete_id","recorded_at");--> statement-breakpoint
CREATE INDEX "account_history_recorded" ON "athletes"."account_history" ("recorded_at");--> statement-breakpoint
CREATE UNIQUE INDEX "account_history_sign_in" ON "athletes"."account_history" ("athlete_id","happened_at") WHERE "kind" = 'signed in';--> statement-breakpoint
ALTER TABLE "athletes"."account_history" ADD CONSTRAINT "account_history_athlete_id_athletes_id_fkey" FOREIGN KEY ("athlete_id") REFERENCES "athletes"."athletes"("id");