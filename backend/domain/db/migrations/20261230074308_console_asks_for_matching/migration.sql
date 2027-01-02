-- Syncing Activities also compares those already stored with the plan again: domain/console/README.md, "Doing something again".
ALTER POLICY messages_console_insert ON outbox.messages
  WITH CHECK (
    athlete_id = (SELECT athletes.console_athlete_id())
    AND type IN ('catch up activities', 'deliver workouts', 'read entitlement', 'match activities')
    AND payload = '{}'::jsonb
  );
