-- Replies to a ticket, and what became of them. backend/domain/support/README.md.
ALTER POLICY audit_lines_tickets_select ON console.audit_lines
  USING (at = now() AND action IN ('opened_ticket', 'closed_ticket', 'reopened_ticket', 'replied_to_ticket'));
--> statement-breakpoint
ALTER POLICY audit_lines_tickets_insert ON console.audit_lines
  WITH CHECK (
    action IN ('opened_ticket', 'closed_ticket', 'reopened_ticket', 'replied_to_ticket')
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
    AND action NOT IN ('read_health_data', 'closed_health_data', 'opened_ticket', 'closed_ticket', 'reopened_ticket', 'replied_to_ticket')
  );
--> statement-breakpoint
-- A reply is read and written like the email it answers: only under its ticket's audit line. Its text is never changed.
GRANT SELECT, INSERT (id, ticket_number, answers, body) ON support.replies TO trainwise_console_tickets;
--> statement-breakpoint
CREATE POLICY replies_console_select ON support.replies FOR SELECT TO trainwise_console_tickets
  USING (ticket_number = (SELECT support.audited_ticket()));
--> statement-breakpoint
CREATE POLICY replies_console_insert ON support.replies FOR INSERT TO trainwise_console_tickets
  WITH CHECK (ticket_number = (SELECT support.audited_ticket()));
--> statement-breakpoint
-- The Message-ID a reply names in its own headers.
GRANT SELECT (message_id) ON support.messages TO trainwise_console_tickets;
--> statement-breakpoint
-- What became of a reply is noted once it was sent, which is after its audit line's transaction, and holds nothing anyone wrote.
GRANT SELECT, INSERT (reply_id, ticket_number), UPDATE (state, tried_at, failure, message_id, sent_at) ON support.sendings TO trainwise_console_tickets;
--> statement-breakpoint
CREATE POLICY sendings_console_select ON support.sendings FOR SELECT TO trainwise_console_tickets
  USING (true);
--> statement-breakpoint
CREATE POLICY sendings_console_insert ON support.sendings FOR INSERT TO trainwise_console_tickets
  WITH CHECK (ticket_number = (SELECT support.audited_ticket()));
--> statement-breakpoint
-- Tried again only under a new line; otherwise only the one being sent gets its outcome.
CREATE POLICY sendings_console_update ON support.sendings FOR UPDATE TO trainwise_console_tickets
  USING (state = 'sending' OR ticket_number = (SELECT support.audited_ticket()))
  WITH CHECK (state <> 'sending' OR ticket_number = (SELECT support.audited_ticket()));
--> statement-breakpoint
-- A ticket waits on the Athlete from the moment its reply went out.
CREATE POLICY tickets_console_replied ON support.tickets FOR UPDATE TO trainwise_console_tickets
  USING (number IN (SELECT ticket_number FROM support.sendings WHERE sent_at = now()))
  WITH CHECK (state = 'waiting');
--> statement-breakpoint
-- An answer names the reply it answers, whose text this login never reads.
GRANT SELECT (ticket_number, message_id) ON support.sendings TO trainwise_support;
--> statement-breakpoint
CREATE POLICY sendings_support_select ON support.sendings FOR SELECT TO trainwise_support
  USING (ticket_number IN (SELECT number FROM support.tickets));
--> statement-breakpoint
ALTER TABLE support.replies FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE support.sendings FORCE ROW LEVEL SECURITY;
