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
ALTER TABLE "athletes"."athlete_profiles" ADD CONSTRAINT "athlete_profiles_athlete_id_athletes_id_fk" FOREIGN KEY ("athlete_id") REFERENCES "athletes"."athletes"("id") ON DELETE no action ON UPDATE no action;