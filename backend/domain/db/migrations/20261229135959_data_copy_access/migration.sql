-- domain/data-copy/README.md: an Athlete's Data Copy holds the history of their account, read as they are.
GRANT SELECT ON athletes.account_history TO trainwise_api;
--> statement-breakpoint
CREATE POLICY account_history_select ON athletes.account_history FOR SELECT TO trainwise_api
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
-- Reads the Athlete's own support email, and what operators did for them, for their Data Copy, and nothing else.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'trainwise_copy') THEN
    CREATE ROLE trainwise_copy NOLOGIN NOBYPASSRLS;
  END IF;
END
$$;
--> statement-breakpoint
-- Not inherited, so no other request holds it.
GRANT trainwise_copy TO trainwise_worker WITH INHERIT FALSE, SET TRUE;
--> statement-breakpoint
GRANT USAGE ON SCHEMA athletes, console, support TO trainwise_copy;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION athletes.current_athlete_id() TO trainwise_copy;
--> statement-breakpoint
GRANT SELECT (number, athlete_id, state, opened_at, closed_at) ON support.tickets TO trainwise_copy;
--> statement-breakpoint
CREATE POLICY tickets_copy ON support.tickets FOR SELECT TO trainwise_copy
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
GRANT SELECT (id, ticket_number, received_at, from_address, subject, body, cut, attachments) ON support.messages TO trainwise_copy;
--> statement-breakpoint
-- Only confirmed email, from an address the transaction names, which are the ones the User has proved theirs.
CREATE POLICY messages_copy ON support.messages FOR SELECT TO trainwise_copy
  USING (
    confirmed
    AND from_address = ANY (string_to_array(current_setting('app.copying_addresses', true), E'\n'))
    AND ticket_number IN (SELECT number FROM support.tickets)
  );
--> statement-breakpoint
GRANT SELECT (id, ticket_number, answers, written_at, body) ON support.replies TO trainwise_copy;
--> statement-breakpoint
-- Only to an email the policy above shows, and not one that surely never went out.
CREATE POLICY replies_copy ON support.replies FOR SELECT TO trainwise_copy
  USING (
    answers IN (SELECT id FROM support.messages)
    AND id IN (SELECT reply_id FROM support.sendings WHERE state <> 'failed')
  );
--> statement-breakpoint
GRANT SELECT (reply_id, state) ON support.sendings TO trainwise_copy;
--> statement-breakpoint
CREATE POLICY sendings_copy ON support.sendings FOR SELECT TO trainwise_copy
  USING (ticket_number IN (SELECT number FROM support.tickets));
--> statement-breakpoint
-- Never the operator. The id is only what the lines are read in order by.
GRANT SELECT (id, athlete_id, at, action, reason, ticket_number) ON console.audit_lines TO trainwise_copy;
--> statement-breakpoint
CREATE POLICY audit_lines_copy ON console.audit_lines FOR SELECT TO trainwise_copy
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
