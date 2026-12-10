-- coaching/README.md: a turn is numbered as it settles, so an Update sends each settled turn once, in order.
GRANT UPDATE (settled_seq) ON coaching.turns TO trainwise_api;
--> statement-breakpoint
-- Turns settled before the numbering, in the order they were asked.
UPDATE coaching.turns AS turn SET settled_seq = numbered.seq
FROM (
  SELECT id, row_number() OVER (PARTITION BY athlete_id ORDER BY asked_at, id) AS seq
  FROM coaching.turns
  WHERE outcome IS NOT NULL
) AS numbered
WHERE turn.id = numbered.id;
