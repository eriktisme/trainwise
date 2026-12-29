-- Support email as tickets. backend/domain/support/README.md.
DO $$
BEGIN
  -- Made locally, with their passwords, by local-worker-login.sql before any migration.
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'trainwise_support') THEN
    CREATE ROLE trainwise_support LOGIN NOBYPASSRLS NOINHERIT;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'trainwise_console_tickets') THEN
    CREATE ROLE trainwise_console_tickets LOGIN NOBYPASSRLS NOINHERIT;
  END IF;
END
$$;
--> statement-breakpoint
-- trainwise_support stores the email that comes in. It acts for the one sender its transaction names, and reads nothing anyone wrote.
GRANT USAGE ON SCHEMA athletes, support TO trainwise_support;
--> statement-breakpoint
CREATE FUNCTION support.sender() RETURNS text
  LANGUAGE sql STABLE
  AS $$
    SELECT nullif(current_setting('app.support_sender', true), '')
  $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION support.sender() FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION support.sender() TO trainwise_support;
--> statement-breakpoint
GRANT SELECT (id, user_id) ON athletes.athletes TO trainwise_support;
--> statement-breakpoint
CREATE POLICY athletes_support ON athletes.athletes FOR SELECT TO trainwise_support
  USING (user_id = nullif(current_setting('app.support_user_id', true), ''));
--> statement-breakpoint
-- The Athlete of the User Clerk found behind the sender's address, or null; the policy above shows its caller at most that one.
CREATE FUNCTION support.athlete_id() RETURNS uuid
  LANGUAGE sql STABLE
  AS $$
    SELECT id FROM athletes.athletes
  $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION support.athlete_id() FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION support.athlete_id() TO trainwise_support;
--> statement-breakpoint
GRANT SELECT (number, athlete_id, sender, confirmed, state, closed_at, match_tried_at) ON support.tickets TO trainwise_support;
--> statement-breakpoint
CREATE POLICY tickets_support_select ON support.tickets FOR SELECT TO trainwise_support
  USING (sender = (SELECT support.sender()) OR athlete_id = (SELECT support.athlete_id()));
--> statement-breakpoint
-- The nightly run asks Clerk again about every address that is no Athlete's yet.
CREATE POLICY tickets_support_unmatched ON support.tickets FOR SELECT TO trainwise_support
  USING (athlete_id IS NULL);
--> statement-breakpoint
GRANT INSERT (athlete_id, sender, confirmed, automatic) ON support.tickets TO trainwise_support;
--> statement-breakpoint
CREATE POLICY tickets_support_insert ON support.tickets FOR INSERT TO trainwise_support
  WITH CHECK (
    sender IS NOT DISTINCT FROM (SELECT support.sender())
    AND (athlete_id IS NULL OR athlete_id = (SELECT support.athlete_id()))
  );
--> statement-breakpoint
GRANT UPDATE (athlete_id, state, last_mail_at, closed_at, match_tried_at) ON support.tickets TO trainwise_support;
--> statement-breakpoint
CREATE POLICY tickets_support_update ON support.tickets FOR UPDATE TO trainwise_support
  USING (sender = (SELECT support.sender()) OR athlete_id = (SELECT support.athlete_id()))
  WITH CHECK (athlete_id IS NULL OR athlete_id = (SELECT support.athlete_id()));
--> statement-breakpoint
-- Never the subject or the text, which this login only ever adds.
GRANT SELECT (ticket_number, message_id, received_at, confirmed) ON support.messages TO trainwise_support;
--> statement-breakpoint
-- The last hour's from everyone too, which is what a flood is counted by.
CREATE POLICY messages_support_select ON support.messages FOR SELECT TO trainwise_support
  USING (
    received_at > now() - interval '1 hour'
    OR ticket_number IN (SELECT number FROM support.tickets)
  );
--> statement-breakpoint
GRANT INSERT ON support.full_hours TO trainwise_support;
--> statement-breakpoint
CREATE POLICY full_hours_support_insert ON support.full_hours FOR INSERT TO trainwise_support
  WITH CHECK (hour = date_trunc('hour', now()));
--> statement-breakpoint
GRANT INSERT (ticket_number, fingerprint, message_id, from_address, from_name, confirmed, automatic, subject, body, cut, attachments) ON support.messages TO trainwise_support;
--> statement-breakpoint
CREATE POLICY messages_support_insert ON support.messages FOR INSERT TO trainwise_support
  WITH CHECK (
    ticket_number IN (
      SELECT number FROM support.tickets
      WHERE sender IS NOT DISTINCT FROM (SELECT support.sender())
        OR athlete_id = (SELECT support.athlete_id())
    )
  );
--> statement-breakpoint
-- trainwise_console_tickets reads tickets for an operator, and nothing else of anyone's: the console's everyday login reads none of them.
GRANT USAGE ON SCHEMA console, support TO trainwise_console_tickets;
--> statement-breakpoint
GRANT INSERT (operator, athlete_id, action, reason, ticket_number) ON console.audit_lines TO trainwise_console_tickets;
--> statement-breakpoint
GRANT SELECT (at, action, ticket_number) ON console.audit_lines TO trainwise_console_tickets;
--> statement-breakpoint
-- A line's time is when its transaction began, so these are the lines this transaction wrote.
CREATE POLICY audit_lines_tickets_select ON console.audit_lines FOR SELECT TO trainwise_console_tickets
  USING (at = now() AND action IN ('opened_ticket', 'closed_ticket', 'reopened_ticket'));
--> statement-breakpoint
-- The ticket this transaction wrote its audit line for, or null, so nothing in a ticket is read or changed without one.
CREATE FUNCTION support.audited_ticket() RETURNS integer
  LANGUAGE sql STABLE
  AS $$
    SELECT max(ticket_number) FROM console.audit_lines
  $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION support.audited_ticket() FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION support.audited_ticket() TO trainwise_console_tickets;
--> statement-breakpoint
CREATE POLICY audit_lines_tickets_insert ON console.audit_lines FOR INSERT TO trainwise_console_tickets
  WITH CHECK (
    action IN ('opened_ticket', 'closed_ticket', 'reopened_ticket')
    AND reason = 'answering_ticket'
    AND EXISTS (
      SELECT FROM support.tickets
      WHERE tickets.number = audit_lines.ticket_number
        AND tickets.athlete_id IS NOT DISTINCT FROM audit_lines.athlete_id
    )
  );
--> statement-breakpoint
ALTER POLICY audit_lines_console_insert ON console.audit_lines
  WITH CHECK (
    (athlete_id IS NULL OR athlete_id = (SELECT athletes.console_athlete_id()))
    AND action NOT IN ('read_health_data', 'closed_health_data', 'opened_ticket', 'closed_ticket', 'reopened_ticket')
  );
--> statement-breakpoint
-- What the list shows of every ticket: never the sender's address.
GRANT SELECT (number, athlete_id, automatic, state, opened_at, last_mail_at, closed_at) ON support.tickets TO trainwise_console_tickets;
--> statement-breakpoint
CREATE POLICY tickets_console_select ON support.tickets FOR SELECT TO trainwise_console_tickets
  USING (true);
--> statement-breakpoint
GRANT UPDATE (state, closed_at) ON support.tickets TO trainwise_console_tickets;
--> statement-breakpoint
CREATE POLICY tickets_console_update ON support.tickets FOR UPDATE TO trainwise_console_tickets
  USING (number = (SELECT support.audited_ticket()));
--> statement-breakpoint
GRANT SELECT (id, ticket_number, received_at, from_address, from_name, confirmed, automatic, subject, body, cut, attachments) ON support.messages TO trainwise_console_tickets;
--> statement-breakpoint
CREATE POLICY messages_console_select ON support.messages FOR SELECT TO trainwise_console_tickets
  USING (ticket_number = (SELECT support.audited_ticket()));
--> statement-breakpoint
-- A ticket's messages go with it, through their foreign key.
GRANT USAGE ON SCHEMA support TO trainwise_erasure;
--> statement-breakpoint
GRANT SELECT (athlete_id, sender, closed_at, last_mail_at), DELETE ON support.tickets TO trainwise_erasure;
--> statement-breakpoint
CREATE POLICY tickets_erase_select ON support.tickets FOR SELECT TO trainwise_erasure
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY tickets_erase ON support.tickets FOR DELETE TO trainwise_erasure
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
-- Tickets no Athlete was found for, from an address of the User being erased.
CREATE POLICY tickets_erase_address_select ON support.tickets FOR SELECT TO trainwise_erasure
  USING (athlete_id IS NULL AND sender = ANY (string_to_array(current_setting('app.erasing_addresses', true), E'\n')));
--> statement-breakpoint
CREATE POLICY tickets_erase_address ON support.tickets FOR DELETE TO trainwise_erasure
  USING (athlete_id IS NULL AND sender = ANY (string_to_array(current_setting('app.erasing_addresses', true), E'\n')));
--> statement-breakpoint
-- The nightly run deletes across Athletes, and only what was closed longer ago than KEEP_CLOSED_MONTHS, or left open with no Athlete since; change both together.
CREATE POLICY tickets_forget_select ON support.tickets FOR SELECT TO trainwise_erasure
  USING (
    closed_at < now() - interval '12 months'
    OR (athlete_id IS NULL AND closed_at IS NULL AND last_mail_at < now() - interval '12 months')
  );
--> statement-breakpoint
CREATE POLICY tickets_forget ON support.tickets FOR DELETE TO trainwise_erasure
  USING (
    closed_at < now() - interval '12 months'
    OR (athlete_id IS NULL AND closed_at IS NULL AND last_mail_at < now() - interval '12 months')
  );
--> statement-breakpoint
ALTER TABLE support.tickets FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE support.messages FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE support.full_hours FORCE ROW LEVEL SECURITY;
