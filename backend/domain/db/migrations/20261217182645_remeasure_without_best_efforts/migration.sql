-- providers/README.md, "Measuring Activities": a run or ride measured with no Best Efforts or power curve was kept as null, like one not measured yet, so it is measured once more to keep an empty list.
-- FORCE holds the owner to policies too, and the owner has none, so it is lifted for this one change.
ALTER TABLE training.activities NO FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
UPDATE training.activities SET measured_at = NULL
WHERE measured_at IS NOT NULL AND provider IS NOT NULL
  AND ((sport = 'running' AND best_efforts IS NULL) OR (sport = 'cycling' AND power_curve IS NULL));
--> statement-breakpoint
ALTER TABLE training.activities FORCE ROW LEVEL SECURITY;
