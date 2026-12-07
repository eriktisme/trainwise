import { sql } from 'drizzle-orm'
import { pgRole } from 'drizzle-orm/pg-core'

/*
 * Row-level security, the wall behind the code. Every request's transaction
 * runs as `trainwise_api`, a role that cannot log in and does not bypass
 * row-level security, and names who it is for in two settings that last only
 * for that transaction. Every table's policy compares its rows against them,
 * so a query that forgets to filter by athlete still returns only the
 * signed-in athlete's rows. 0001_api_role.sql makes the role.
 */
export const apiRole = pgRole('trainwise_api').existing()

/*
 * The signed-in Athlete's ID, or null when the transaction names none. A
 * setting that a transaction on the same connection set earlier reads as ''
 * once that transaction ends, hence the nullif, so such a row matches nothing
 * rather than failing on a cast.
 */
export const signedInAthlete = sql`nullif(current_setting('app.athlete_id', true), '')::uuid`

/* The signed-in User's Clerk ID, which only finds the User's own Athlete. */
export const signedInUser = sql`nullif(current_setting('app.user_id', true), '')`
