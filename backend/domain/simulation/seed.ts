import { addSyntheticAthlete } from '@/domain/contexts/athletes'
import { type NewActivity, recordActivities } from '@/domain/contexts/training'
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
  const refuse = (pair: string, why: string): never => {
    throw new Error(`SYNTHETIC_ATHLETE_USERS has "${pair}": ${why}.`)
  }
  for (const pair of (list ?? '').split(',')) {
    if (pair.trim() === '') continue
    const parts = pair.split('=').map((part) => part.trim())
    const [key, userId] = parts
    if (parts.length !== 2 || !key || !userId) refuse(pair, 'write key=user_id')
    else if (!(key in DEFAULT_USERS))
      refuse(pair, `use a key from ${Object.keys(DEFAULT_USERS).join(', ')}`)
    else users[key] = userId
  }
  const userIds = Object.values(users)
  const shared = userIds.find((userId, i) => userIds.indexOf(userId) !== i)
  if (shared !== undefined)
    refuse(shared, 'a User can hold only one Synthetic Athlete')
  return users as Record<Key, string>
}

// The User is in the seed, so two Users never get the same Activity IDs.
export const seasonFor = (
  athlete: SyntheticAthlete,
  userId: string,
  { seed, endsOn }: { readonly seed: string; readonly endsOn: Date }
): NewActivity[] =>
  simulateSeason(athlete, {
    seed: `${seed}:${userId}`,
    endsOn,
    weeks: SEASON_WEEKS,
  })

export type Seeded = 'added' | 'already synthetic' | 'real athlete'

// Through the Worker's login, so row-level security holds as it does for a request.
export const seedSyntheticAthletes = async (
  connection: Connection,
  users: Readonly<Record<Key, string>>,
  options: { readonly seed: string; readonly endsOn: Date }
): Promise<Record<Key, Seeded>> => {
  const outcomes = {} as Record<Key, Seeded>
  for (const athlete of ROSTER) {
    const userId = users[athlete.key]
    outcomes[athlete.key] = await connection.asUser(userId, async (user) => {
      const added = await addSyntheticAthlete(user)
      if (added.outcome === 'added') {
        const season = seasonFor(athlete, userId, options)
        const recorded = await recordActivities(added.bound, season)
        if (recorded !== season.length)
          throw new Error(
            `Only ${recorded} of the ${athlete.key} season's ${season.length} Activities were new; their IDs are already taken.`
          )
      }
      return added.outcome
    })
  }
  return outcomes
}
