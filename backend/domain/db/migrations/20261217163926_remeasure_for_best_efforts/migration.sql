-- providers/README.md, "Measuring Activities": runs and rides measured before Best Efforts were kept are measured once more, to find them.
-- FORCE holds the owner to policies too, and the owner has none, so it is lifted for this one change.
ALTER TABLE training.activities NO FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
UPDATE training.activities SET measured_at = NULL
WHERE measured_at IS NOT NULL AND provider IS NOT NULL
  AND (sport = 'running' OR (sport = 'cycling' AND average_power IS NOT NULL));
--> statement-breakpoint
ALTER TABLE training.activities FORCE ROW LEVEL SECURITY;
