CREATE TABLE "athletes"."threshold_history" (
	"athlete_id" uuid,
	"sport" "athletes"."threshold_sport",
	"measure" text,
	"value" double precision NOT NULL,
	"set_at" timestamp with time zone,
	CONSTRAINT "threshold_history_pkey" PRIMARY KEY("athlete_id","sport","measure","set_at"),
	CONSTRAINT "threshold_history_measure" CHECK ("measure" in ('pace', 'power', 'heart rate')),
	CONSTRAINT "threshold_history_value" CHECK ("value" > 0)
);
--> statement-breakpoint
ALTER TABLE "athletes"."threshold_history" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "athletes"."threshold_history" ADD CONSTRAINT "threshold_history_athlete_id_athletes_id_fkey" FOREIGN KEY ("athlete_id") REFERENCES "athletes"."athletes"("id");