-- athletes/README.md, "Threshold history": only the mirror adds to it, and a request reads it.
GRANT SELECT ON athletes.threshold_history TO trainwise_api;
--> statement-breakpoint
CREATE POLICY threshold_history_select ON athletes.threshold_history FOR SELECT TO trainwise_api
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
GRANT SELECT, INSERT ON athletes.threshold_history TO trainwise_mirror;
--> statement-breakpoint
CREATE POLICY threshold_history_mirror_select ON athletes.threshold_history FOR SELECT TO trainwise_mirror
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY threshold_history_mirror_insert ON athletes.threshold_history FOR INSERT TO trainwise_mirror
  WITH CHECK (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
GRANT SELECT (athlete_id), DELETE ON athletes.threshold_history TO trainwise_erasure;
--> statement-breakpoint
CREATE POLICY threshold_history_erase_select ON athletes.threshold_history FOR SELECT TO trainwise_erasure
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY threshold_history_erase ON athletes.threshold_history FOR DELETE TO trainwise_erasure
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
-- FORCE holds the owner to policies too, and the owner has none, so it is lifted for this one filling of the past.
ALTER TABLE athletes.athletes NO FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE athletes.sport_thresholds NO FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE planning.season_plan_versions NO FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE planning.forecasts NO FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
-- The past, from the Thresholds each Season Plan Version and weekly Forecast was worked out from, and those held now.
INSERT INTO athletes.threshold_history (athlete_id, sport, measure, value, set_at)
WITH seen AS (
  SELECT v.athlete_id, t->>'sport' AS sport, v.drafted_at AS seen_at, NULL::timestamptz AS set_on, t
  FROM planning.season_plan_versions v, jsonb_array_elements(v.engine_input->'thresholds') t
  UNION ALL
  -- Seen when worked out, as a Version is when drafted; its day is only the Athlete's date.
  SELECT f.athlete_id, t->>'sport', f.worked_out_at, (t->>'setOn')::date::timestamp AT TIME ZONE 'UTC', t
  FROM planning.forecasts f, jsonb_array_elements(f.engine_input->'thresholds') t
  UNION ALL
  SELECT athlete_id, sport::text, now(), set_at,
    jsonb_build_object('thresholdPace', threshold_pace, 'thresholdPower', threshold_power, 'thresholdHeartRate', threshold_heart_rate)
  FROM athletes.sport_thresholds
),
valued AS (
  SELECT seen.athlete_id, seen.sport, seen.seen_at, seen.set_on, m.measure, m.value
  FROM seen, LATERAL (VALUES
    ('pace', (t->>'thresholdPace')::double precision),
    ('power', (t->>'thresholdPower')::double precision),
    ('heart rate', (t->>'thresholdHeartRate')::double precision)
  ) AS m(measure, value)
  WHERE m.value > 0 AND seen.sport IN ('running', 'cycling')
    AND seen.athlete_id IN (SELECT id FROM athletes.athletes)
),
ordered AS (
  SELECT *,
    lag(value) OVER w AS before,
    lag(seen_at) OVER w AS before_at
  FROM valued
  WINDOW w AS (PARTITION BY athlete_id, sport, measure ORDER BY seen_at, value)
)
-- A value is dated when the Provider said it was set, if that falls since it was last seen otherwise, or else when first seen.
SELECT athlete_id, sport::athletes.threshold_sport, measure, value,
  CASE WHEN set_on <= seen_at AND (before_at IS NULL OR set_on > before_at) THEN set_on ELSE seen_at END
FROM ordered
WHERE before IS DISTINCT FROM value
ON CONFLICT DO NOTHING;
--> statement-breakpoint
ALTER TABLE athletes.athletes FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE athletes.sport_thresholds FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE planning.season_plan_versions FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE planning.forecasts FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE athletes.threshold_history FORCE ROW LEVEL SECURITY;
