-- providers/README.md, "Measuring Activities": the runs and long rides of the last six weeks measured before heart-rate drift was kept are measured once more, to find it.
-- FORCE holds the owner to policies too, and the owner has none, so it is lifted for this one change.
ALTER TABLE training.activities NO FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
UPDATE training.activities SET measured_at = NULL
WHERE measured_at IS NOT NULL AND provider IS NOT NULL
  AND average_heart_rate IS NOT NULL
  AND started_at > now() - interval '43 days'
  AND ((sport = 'running' AND duration_seconds >= 3000)
    OR (sport = 'cycling' AND average_power IS NOT NULL AND duration_seconds >= 5400));
--> statement-breakpoint
ALTER TABLE training.activities FORCE ROW LEVEL SECURITY;
