import { addSyntheticAthlete } from '@/domain/contexts/athletes'
import { recordActivities } from '@/domain/contexts/training'
import type { Connection } from '@/domain/db/connection'

import { ROSTER, type SyntheticAthlete } from './roster'
import { simulateSeason } from './season'

type Key = SyntheticAthlete['key']

/** A season long enough for every screen's trends: about six months. */
export const SEASON_WEEKS = 24

/** The seed a local environment uses, so every checkout gets the same seasons. */
export const LOCAL_SEED = 'trainwise'

/*
 * Made-up User IDs for the roster. Nobody can sign in as them, since Clerk
 * makes its own; SYNTHETIC_ATHLETE_USERS names a Clerk test User instead.
 */
const DEFAULT_USERS: Readonly<Record<Key, string>> = {
  'two-event': 'user_synthetic_two_event',
  novice: 'user_synthetic_novice',
  'time-crunched': 'user_synthetic_time_crunched',
}

/**
 * The User each Synthetic Athlete belongs to, from a list such as
 * `two-event=user_abc,novice=user_def`; a Synthetic Athlete it leaves out
 * keeps its made-up User.
 */
export const syntheticUsers = (
  list: string | undefined
): Readonly<Record<Key, string>> => {
  const users: Record<string, string> = { ...DEFAULT_USERS }
  for (const pair of (list ?? '').split(',')) {
    if (pair.trim() === '') continue
    const [key, userId] = pair.split('=').map((part) => part.trim())
    if (key === undefined || !(key in DEFAULT_USERS) || !userId)
      throw new Error(
        `SYNTHETIC_ATHLETE_USERS has "${pair}"; write key=user_id, with a key from: ${Object.keys(DEFAULT_USERS).join(', ')}.`
      )
    users[key] = userId
  }
  return users as Record<Key, string>
}

export type Seeded = 'added' | 'already synthetic' | 'real athlete'

/**
 * Gives each User their Synthetic Athlete with a season of Activities, in one
 * transaction each, as the Worker's login, so row-level security holds. A
 * Synthetic Athlete already there keeps its season, so it is safe to run on
 * every start; a User with a real Athlete is left as it is.
 */
export const seedSyntheticAthletes = async (
  connection: Connection,
  users: Readonly<Record<Key, string>>,
  { seed, endsOn }: { readonly seed: string; readonly endsOn: Date }
): Promise<Record<Key, Seeded>> => {
  const outcomes = {} as Record<Key, Seeded>
  for (const athlete of ROSTER) {
    outcomes[athlete.key] = await connection.asUser(
      users[athlete.key],
      async (user) => {
        const added = await addSyntheticAthlete(user)
        if (added.outcome === 'added')
          await recordActivities(
            added.bound,
            simulateSeason(athlete, { seed, endsOn, weeks: SEASON_WEEKS })
          )
        return added.outcome
      }
    )
  }
  return outcomes
}
