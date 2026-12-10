import { v7 as uuidv7 } from 'uuid'

import {
  addSyntheticAthlete,
  availabilityOf,
  mirrorThresholds,
  setAvailability,
} from '@/domain/contexts/athletes'
import {
  addGoalEvent,
  approveSeasonPlan,
  currentSeasonPlanOf,
  draftSeasonPlan,
  type GoalEvent,
  goalEventsOf,
} from '@/domain/contexts/planning'
import { recordActivities } from '@/domain/contexts/training'
import { recordWellnessFrom } from '@/domain/contexts/wellness'
import {
  actForUser,
  type AthleteScope,
  type Connection,
  type JobsConnection,
} from '@/domain/db/connection'

import { seededRandom } from './random'
import { ROSTER, type SyntheticAthlete } from './roster'
import { type Season, simulateSeason } from './season'
import { syntheticThresholds } from './thresholds'

type Key = SyntheticAthlete['key']

// About six months, long enough for every trend a screen draws.
export const SEASON_WEEKS = 24

export const LOCAL_SEED = 'trainwise'

// Clerk never makes these IDs, so nobody can sign in as them.
const DEFAULT_USERS: Readonly<Record<Key, string>> = {
  'two-event': 'user_synthetic_two_event',
  novice: 'user_synthetic_novice',
  'time-crunched': 'user_synthetic_time_crunched',
  rising: 'user_synthetic_rising',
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
): Season =>
  simulateSeason(athlete, {
    seed: `${seed}:${userId}`,
    endsOn,
    weeks: SEASON_WEEKS,
  })

const DAY_MS = 24 * 60 * 60 * 1000

const dayOf = (moment: Date): string => moment.toISOString().slice(0, 10)

/*
 * The roster's Goal Events, dated from `today`. Each ID comes from the User,
 * the roster entry, the name and the date, never from the day seeding runs,
 * so a Goal Event keeps its ID however often seeding runs again.
 */
export const goalEventsFor = (
  athlete: SyntheticAthlete,
  userId: string,
  today: string
): GoalEvent[] =>
  athlete.goalEvents.map(({ inDays, ...event }) => {
    const held = Date.parse(`${today}T00:00:00Z`) + inDays * DAY_MS
    const date = dayOf(new Date(held))
    const random = seededRandom(
      `${userId}:${athlete.key}:${event.name}:${date}`
    )
    return {
      ...event,
      id: uuidv7({
        msecs: held,
        random: Uint8Array.from({ length: 16 }, () =>
          Math.floor(random() * 256)
        ),
      }),
      date,
    }
  })

/*
 * Gives a Synthetic Athlete their Availability, again each roster Goal Event
 * with none of its name ahead of `today`, and an approved Season Plan built
 * towards them. A Goal Event still ahead never moves. The jobs Worker never drafts for a
 * Synthetic Athlete, so seeding is the one way they get a plan.
 */
export const draftSyntheticSeason = async (
  athlete: AthleteScope,
  synthetic: SyntheticAthlete,
  userId: string,
  today: string
): Promise<void> => {
  if ((await availabilityOf(athlete)) === undefined)
    await setAvailability(athlete, synthetic.availability)
  const ahead = new Set(
    (await goalEventsOf(athlete))
      .filter(({ date }) => date >= today)
      .map(({ name }) => name)
  )
  const due = goalEventsFor(synthetic, userId, today).filter(
    ({ name }) => !ahead.has(name)
  )
  for (const event of due) {
    const answer = await addGoalEvent(athlete, event, {
      id: event.id,
      createdAt: new Date(`${today}T12:00:00Z`),
    })
    if (answer.status === 'refused')
      throw new Error(
        `The ${synthetic.key} Goal Event ${event.name} was refused: ${answer.reason}.`
      )
  }
  if (due.length === 0 && (await currentSeasonPlanOf(athlete)) !== null) return
  const id = uuidv7()
  const drafted = await draftSeasonPlan(athlete, { id, startsOn: today })
  const approved = await approveSeasonPlan(athlete, { id })
  if (drafted.status !== 'accepted' || approved.status !== 'accepted')
    throw new Error(`The ${synthetic.key} Season Plan was not drafted.`)
}

export type Seeded = 'added' | 'already synthetic' | 'real athlete'

export interface SeedConnections {
  /** The API Worker's login, which adds the Athlete and their season. */
  readonly worker: Connection
  /** The jobs Worker's login, the only one that may take trainwise_mirror and write Thresholds. */
  readonly jobs: JobsConnection
}

// Through the Workers' logins, so row-level security holds as it does for a request and a job.
export const seedSyntheticAthletes = async (
  connections: SeedConnections,
  users: Readonly<Record<Key, string>>,
  options: { readonly seed: string; readonly endsOn: Date }
): Promise<Record<Key, Seeded>> => {
  const outcomes = {} as Record<Key, Seeded>
  for (const athlete of ROSTER) {
    const userId = users[athlete.key]
    const seeded = await connections.worker.asUser(userId, async (user) => {
      const added = await addSyntheticAthlete(user)
      if (added.outcome === 'added') {
        const { activities, wellness } = seasonFor(athlete, userId, options)
        const recorded = await recordActivities(added.bound, activities)
        if (recorded !== activities.length)
          throw new Error(
            `Only ${recorded} of the ${athlete.key} season's ${activities.length} Activities were new; their IDs are already taken.`
          )
        const first = wellness[0]
        const last = wellness.at(-1)
        if (first !== undefined && last !== undefined)
          await recordWellnessFrom(
            added.bound,
            // Not Intervals.icu, so it is never taken for a connected Athlete's.
            { provider: 'synthetic', account: athlete.key },
            {
              window: { oldest: first.day, newest: last.day },
              at: options.endsOn,
            },
            wellness
          )
      }
      return added.outcome === 'real athlete'
        ? { outcome: added.outcome }
        : { outcome: added.outcome, athleteId: added.bound.athleteId }
    })
    // Every start, so a Synthetic Athlete seeded before Thresholds existed gets them too.
    if (seeded.athleteId !== undefined) {
      const athleteId = seeded.athleteId
      // Directly as the User, since asRealAthlete, the way in for every job, refuses a Synthetic Athlete by design.
      await connections.jobs[actForUser](userId, (user) =>
        mirrorThresholds(
          user.forAthlete(athleteId),
          syntheticThresholds(athlete.body, options.endsOn),
          options.endsOn
        )
      )
      // From the real today when the season ended earlier, as a spec's fixed day does, so a Goal Event is always ahead.
      const today = dayOf(
        new Date(Math.max(options.endsOn.getTime(), Date.now()))
      )
      await connections.worker.asUser(userId, (user) =>
        draftSyntheticSeason(user.forAthlete(athleteId), athlete, userId, today)
      )
    }
    outcomes[athlete.key] = seeded.outcome
  }
  return outcomes
}
