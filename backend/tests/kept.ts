/*
 * Every table in the app's schemas that no eraser names, with why erasing an
 * account may leave it: none of these holds anything about a person once it is done.
 */
export const KEPT: Readonly<Record<string, string>> = {
  'athletes.erased_users':
    'remembers for a day that a User was erased, by their Clerk ID alone, so a session still valid cannot make them a new Athlete',
  'coaching.lost_sends':
    'a send to Anthropic whose answer was lost, by its IDs, which name no one once the rest is erased, kept until the hourly sweep deletes the batch it made',
  'console.audit_lines':
    'what operators did in the console, moved to one random ID as the Athlete is erased, so the record stays and names no one',
  'drizzle.__drizzle_migrations': 'the record of applied migrations',
  'providers.revocations':
    'an Intervals.icu token to revoke once it answers, sealed under a random ID, kept until then and for 30 days at most',
  'support.full_hours':
    'an hour in which more support email came than is taken, with nothing about anyone',
  'support.messages':
    'the emails of a support ticket, which the database deletes with their ticket',
  'support.replies':
    'what an operator answered on a support ticket, which the database deletes with its ticket',
  'support.sendings':
    'what became of each of those replies, which the database deletes with its ticket',
  'season_log.subscribers':
    'a waitlist address that confirmed it wants the season log, tied to no account, which leaves when its owner unsubscribes from any season log email',
}
