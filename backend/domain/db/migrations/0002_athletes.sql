CREATE SCHEMA "athletes";
--> statement-breakpoint
CREATE TABLE "athletes"."athlete_profiles" (
	"athlete_id" uuid PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "athletes"."athlete_profiles" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "athletes"."athletes" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "athletes_user_id_unique" UNIQUE("user_id")
);
--> statement-breakpoint
ALTER TABLE "athletes"."athletes" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "athletes"."athlete_profiles" ADD CONSTRAINT "athlete_profiles_athlete_id_athletes_id_fk" FOREIGN KEY ("athlete_id") REFERENCES "athletes"."athletes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE POLICY "athlete_profiles_own" ON "athletes"."athlete_profiles" AS PERMISSIVE FOR ALL TO "trainwise_api" USING ("athletes"."athlete_profiles"."athlete_id" = nullif(current_setting('app.athlete_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "athletes_own" ON "athletes"."athletes" AS PERMISSIVE FOR ALL TO "trainwise_api" USING ("athletes"."athletes"."id" = nullif(current_setting('app.athlete_id', true), '')::uuid or "athletes"."athletes"."user_id" = nullif(current_setting('app.user_id', true), ''));