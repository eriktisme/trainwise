import { addSyntheticAthlete } from '@/domain/contexts/athletes'
import { recordActivities } from '@/domain/contexts/training'
import type { Connection } from '@/domain/db/connection'

import { ROSTER, type SyntheticAthlete } from './roster'
import { simulateSeason } from './season'

type Key = SyntheticAthlete['key']

// About six months, long enough for every trend a screen draws.
export const SEASON_WEEKS = 24

export const LOCAL_SEED = 'trainwise'

// Clerk never makes these IDs, so nobody can sign in as them.
const DEFAULT_USERS: Readonly<Record<Key, string>> = {
  'two-event': 'user_synthetic_two_event',
  novice: 'user_synthetic_novice',
  'time-crunched': 'user_synthetic_time_crunched',
}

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

// Through the Worker's login, so row-level security holds as it does for a request.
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
