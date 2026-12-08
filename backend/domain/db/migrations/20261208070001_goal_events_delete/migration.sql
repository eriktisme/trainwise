-- Removing a Goal Event now deletes it, so none of its details stay; planning/README.md, "The rules".
-- FORCE holds the owner to policies too, and the owner has none, so it is lifted for this one delete.
ALTER TABLE planning.goal_events NO FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
DELETE FROM planning.goal_events WHERE removed_at IS NOT NULL;
--> statement-breakpoint
ALTER TABLE planning.goal_events FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
GRANT DELETE ON planning.goal_events TO trainwise_api;
--> statement-breakpoint
CREATE POLICY goal_events_delete ON planning.goal_events FOR DELETE TO trainwise_api
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
