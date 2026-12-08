-- A User just erased; domain/erasure/README.md says why signIn refuses them and why the row lasts a day.
ALTER TABLE athletes.erased_users FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
GRANT SELECT (user_id) ON athletes.erased_users TO trainwise_api;
--> statement-breakpoint
CREATE POLICY erased_users_own ON athletes.erased_users FOR SELECT TO trainwise_api
  USING (user_id = nullif(current_setting('app.user_id', true), ''));
--> statement-breakpoint
GRANT INSERT (user_id) ON athletes.erased_users TO trainwise_erasure;
--> statement-breakpoint
CREATE POLICY erased_users_erase ON athletes.erased_users FOR INSERT TO trainwise_erasure
  WITH CHECK (user_id = nullif(current_setting('app.user_id', true), ''));
--> statement-breakpoint
-- Forgetting reads only erased_at, and no policy lets it delete a row younger than a day.
GRANT SELECT (erased_at), DELETE ON athletes.erased_users TO trainwise_erasure;
--> statement-breakpoint
CREATE POLICY erased_users_forget_select ON athletes.erased_users FOR SELECT TO trainwise_erasure
  USING (erased_at < now() - interval '1 day');
--> statement-breakpoint
CREATE POLICY erased_users_forget ON athletes.erased_users FOR DELETE TO trainwise_erasure
  USING (erased_at < now() - interval '1 day');
