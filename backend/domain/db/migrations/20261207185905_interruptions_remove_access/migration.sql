-- An Athlete may remove their own time off; the Update sends every Interruption whole, so no tombstone is kept.
GRANT DELETE ON athletes.interruptions TO trainwise_api;
--> statement-breakpoint
GRANT UPDATE (ease_back) ON athletes.interruptions TO trainwise_api;
--> statement-breakpoint
CREATE POLICY interruptions_delete ON athletes.interruptions FOR DELETE TO trainwise_api
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
