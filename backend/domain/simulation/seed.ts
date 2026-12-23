import { v7 as uuidv7 } from 'uuid'

import {
  addSyntheticAthlete,
  type Availability,
  availabilityOf,
  keepTimeZone,
  mirrorThresholds,
  setAvailability,
} from '@/domain/contexts/athletes'
import {
  addGoalEvent,
  approveSeasonPlan,
  closeWeeks,
  currentSeasonPlanOf,
  draftSeasonPlan,
  type GoalEvent,
  goalEventsOf,
  seedSeasonPlan,
  updateForecasts,
  workoutsPlannedBetween,
} from '@/domain/contexts/planning'
import {
  activitiesOf,
  matchActivities,
  recordActivities,
} from '@/domain/contexts/training'
import {
  type ProviderWellnessDay,
  recordWellnessFrom,
  wellnessOf,
} from '@/domain/contexts/wellness'
import {
  actForUser,
  type AthleteScope,
  type Connection,
  type JobsConnection,
} from '@/domain/db/connection'
import { dayIn } from '@/domain/platform/time-zone'

import { seededRandom } from './random'
import { ROSTER, syntheticAthlete, type SyntheticAthlete } from './roster'
import { wallClockOf } from './fast-forward/clock'
import {
  carriedOut,
  type Season,
  simulateSeason,
  wellnessRandom,
} from './season'
import { simulateWellness } from './wellness'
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
): Season => {
  const season = simulateSeason(athlete, {
    seed: `${seed}:${userId}`,
    endsOn,
    weeks: SEASON_WEEKS,
  })
  // Each one's own day where the athlete lives, as an import from Intervals.icu stores it.
  return {
    ...season,
    activities: season.activities.map((activity) => ({
      ...activity,
      startedOn: dayIn(activity.startedAt, athlete.timeZone),
    })),
  }
}

const DAY_MS = 24 * 60 * 60 * 1000

// Not Intervals.icu, so it is never taken for a connected Athlete's.
const storeWellness = async (
  athlete: AthleteScope,
  synthetic: SyntheticAthlete,
  days: readonly ProviderWellnessDay[],
  at: Date
): Promise<void> => {
  const oldest = days[0]?.day
  const newest = days.at(-1)?.day
  if (oldest === undefined || newest === undefined) return
  const recorded = await recordWellnessFrom(
    athlete,
    { provider: 'synthetic', account: synthetic.key },
    { window: { oldest, newest }, at },
    days
  )
  if (recorded.outcome === 'stale')
    throw new Error(
      `The ${synthetic.key} wellness was not stored: a seeding at or after ${at.toISOString()} stored it first.`
    )
}

/*
 * The mornings after the last one stored, up to `endsOn`, simulated from the
 * stored Activities. Only new days are kept: a fresh season's mornings follow
 * the roster's pattern to its end, while its last Weeks of Activities follow
 * the first plan, so the days already stored could come out differently. One
 * seeded before Wellness existed gets none.
 */
const extendWellness = async (
  athlete: AthleteScope,
  synthetic: SyntheticAthlete,
  userId: string,
  { seed, endsOn }: { readonly seed: string; readonly endsOn: Date }
): Promise<void> => {
  const stored = await wellnessOf(athlete, {
    from: '1970-01-01',
    to: dayIn(endsOn, synthetic.timeZone),
  })
  const first = stored[0]?.day
  const last = stored.at(-1)?.day
  if (first === undefined || last === undefined) return
  // On the athlete's wall clock, as simulateSeason works out the season's wellness.
  const sessions = (await activitiesOf(athlete)).map((activity) => ({
    ...activity,
    startedAt: new Date(wallClockOf(activity.startedAt, synthetic.timeZone)),
  }))
  const days = simulateWellness(synthetic, sessions, {
    firstDay: Date.parse(`${first}T00:00:00Z`),
    endsOn: new Date(wallClockOf(endsOn, synthetic.timeZone)),
    weeks: SEASON_WEEKS,
    random: wellnessRandom(`${seed}:${userId}`, synthetic),
  })
  await storeWellness(
    athlete,
    synthetic,
    days.filter(({ day }) => day > last),
    endsOn
  )
}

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
  const current = await currentSeasonPlanOf(athlete)
  if (due.length === 0 && current !== null) return
  const id = uuidv7()
  if (current === null) {
    // Weeks back, so the plan has Weeks behind it to judge, as an Athlete a month into their season does.
    const seeded = await seedSeasonPlan(athlete, {
      id,
      startsOn: firstPlanDay(today),
    })
    if (seeded.status !== 'accepted')
      throw new Error(`The ${synthetic.key} Season Plan was not drafted.`)
    return
  }
  const drafted = await draftSeasonPlan(athlete, { id, startsOn: today })
  const approved = await approveSeasonPlan(athlete, { id })
  if (drafted.status !== 'accepted' || approved.status !== 'accepted')
    throw new Error(`The ${synthetic.key} Season Plan was not drafted.`)
}

/** How many whole Weeks a Synthetic Athlete's first Season Plan has behind it, one more than judging a Strong Point and a Limiter waits for. */
const PLAN_WEEKS_BEHIND = 4

// The Monday PLAN_WEEKS_BEHIND Weeks before the one `today` is in.
const firstPlanDay = (today: string): string => {
  const at = new Date(`${today}T00:00:00Z`)
  const sinceMonday = (at.getUTCDay() + 6) % 7
  return new Date(at.getTime() - (sinceMonday + PLAN_WEEKS_BEHIND * 7) * DAY_MS)
    .toISOString()
    .slice(0, 10)
}

/*
 * Carries out the Weeks of a fresh Synthetic Athlete's first plan behind
 * `today` as reliably as the roster says, and matches what they did to it, as
 * the jobs Worker does for a real Athlete but never for a Synthetic one.
 */
const followFirstPlan = async (
  athlete: AthleteScope,
  synthetic: SyntheticAthlete,
  userId: string,
  {
    seed,
    today,
    doneUntil,
  }: {
    readonly seed: string
    readonly today: string
    // The day their recorded training stops, before today when the season was seeded to end earlier.
    readonly doneUntil: string
  }
): Promise<void> => {
  const from = firstPlanDay(today)
  const current = await currentSeasonPlanOf(athlete)
  const done = carriedOut(
    synthetic,
    (current?.plan.phases ?? [])
      .flatMap(({ weeks }) => weeks)
      .flatMap(({ workouts }) => workouts),
    {
      seed: `${seed}:${userId}`,
      today: doneUntil < today ? doneUntil : today,
      weeks: SEASON_WEEKS,
    }
  ).map((activity) => ({
    ...activity,
    startedOn: dayIn(activity.startedAt, synthetic.timeZone),
  }))
  const recorded = await recordActivities(athlete, done)
  if (recorded !== done.length)
    throw new Error(
      `Only ${recorded} of the ${synthetic.key} plan's ${done.length} Activities were new; their IDs are already taken.`
    )
  await matchActivities(
    athlete,
    (first, last) => workoutsPlannedBetween(athlete, first, last),
    synthetic.timeZone,
    { from, until: today }
  )
}

const LONG_WEEKDAY = new Intl.DateTimeFormat('en-US', {
  weekday: 'long',
  timeZone: 'UTC',
})

const withDay = (availability: Availability, date: string): Availability => {
  const day = LONG_WEEKDAY.format(
    new Date(`${date}T00:00:00Z`)
  ).toLowerCase() as Availability['preferredDays'][number]['day']
  return availability.preferredDays.some((each) => each.day === day)
    ? availability
    : {
        ...availability,
        preferredDays: [
          { day, times: ['morning'] },
          ...availability.preferredDays,
        ],
      }
}

// The roster entry whose fresh season judges its sportive with both a Strong Point and a Limiter, its long ride well short of what the distance needs.
const TEST_SEASON: Key = 'two-event'

/**
 * Gives a signed-in Athlete with no approved plan yet the two-event Synthetic
 * Athlete's season as a first seeding does, its Availability, history, Goal Events and a
 * plan started Weeks back and mostly followed, so the app's end-to-end flows
 * see a judged Strong Point and Limiter from the Training Engine's own
 * output. False, and nothing changed, for an Athlete with a plan already.
 */
export const seedTestSeason = async (
  athlete: AthleteScope,
  today: string,
  timeZone: string | null
): Promise<boolean> => {
  if ((await currentSeasonPlanOf(athlete)) !== null) return false
  const roster = syntheticAthlete(TEST_SEASON)
  // Where the Athlete is, so matching and their Weeks read each Activity on the day they would.
  const synthetic = { ...roster, timeZone: timeZone ?? roster.timeZone }
  const { athleteId } = athlete
  const { activities } = seasonFor(synthetic, athleteId, {
    seed: LOCAL_SEED,
    endsOn: new Date(`${today}T00:00:00Z`),
  })
  await recordActivities(
    athlete,
    activities.filter(
      ({ startedOn }) =>
        startedOn !== undefined &&
        startedOn !== null &&
        startedOn < firstPlanDay(today)
    )
  )
  // Theirs, not the Athlete's own, so the plan and its judgement are the roster's, with today, so a flow always finds a Workout on Home.
  await setAvailability(athlete, withDay(synthetic.availability, today))
  await draftSyntheticSeason(athlete, synthetic, athleteId, today)
  await followFirstPlan(athlete, synthetic, athleteId, {
    seed: LOCAL_SEED,
    today,
    doneUntil: today,
  })
  await updateForecasts(athlete, { weeksBefore: SEASON_WEEKS - 1 })
  await closeWeeks(athlete)
  await updateForecasts(athlete)
  return true
}

export type Seeded = 'added' | 'already synthetic' | 'real athlete'

export interface SeedConnections {
  /** The API Worker's login, which adds the Athlete and their season. */
  readonly worker: Connection
  /** The jobs Worker's login, the only one that may take trainwise_mirror and write Thresholds. */
  readonly jobs: JobsConnection
}

/*
 * Through the Workers' logins, so row-level security holds as it does for a
 * request and a job. Only the Synthetic Athletes given a User, so a spec that
 * needs one does not wait for every season.
 */
export const seedSyntheticAthletes = async (
  connections: SeedConnections,
  users: Readonly<Partial<Record<Key, string>>>,
  options: { readonly seed: string; readonly endsOn: Date }
): Promise<Partial<Record<Key, Seeded>>> => {
  const outcomes: Partial<Record<Key, Seeded>> = {}
  for (const athlete of ROSTER) {
    const userId = users[athlete.key]
    if (userId === undefined) continue
    // From the real today when the season ended earlier, as a spec's fixed day does, so a Goal Event is always ahead; their own day, as their phone counts it.
    const today = dayIn(
      new Date(Math.max(options.endsOn.getTime(), Date.now())),
      athlete.timeZone
    )
    const seeded = await connections.worker.asUser(userId, async (user) => {
      const added = await addSyntheticAthlete(user)
      if (added.outcome === 'added') {
        const season = seasonFor(athlete, userId, options)
        // The Weeks the first plan covers are done from it once it is drafted, as an Athlete following it would.
        const activities = season.activities.filter(
          ({ startedOn }) =>
            startedOn !== undefined &&
            startedOn !== null &&
            startedOn < firstPlanDay(today)
        )
        const { wellness } = season
        const recorded = await recordActivities(added.bound, activities)
        // Rather than leave a part season.
        if (recorded !== activities.length)
          throw new Error(
            `Only ${recorded} of the ${athlete.key} season's ${activities.length} Activities were new; their IDs are already taken.`
          )
        await storeWellness(added.bound, athlete, wellness, options.endsOn)
      }
      // So the local app has this morning's wellness on every later start.
      if (added.outcome === 'already synthetic')
        await extendWellness(added.bound, athlete, userId, options)
      // As a phone sends it, so today is counted where their season was lived, not furthest east.
      if (added.outcome !== 'real athlete')
        await keepTimeZone(added.bound, athlete.timeZone)
      return added.outcome === 'real athlete'
        ? { outcome: added.outcome }
        : {
            outcome: added.outcome,
            athleteId: added.bound.athleteId,
            fresh: added.outcome === 'added',
          }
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
      await connections.worker.asUser(userId, async (user) => {
        const scope = user.forAthlete(athleteId)
        await draftSyntheticSeason(scope, athlete, userId, today)
        if (seeded.fresh)
          await followFirstPlan(scope, athlete, userId, {
            seed: options.seed,
            today,
            // Like the rest of their season, as the Coach eval's does a week before it plans its own.
            doneUntil: dayIn(options.endsOn, athlete.timeZone),
          })
        // The jobs Worker never works one out for a Synthetic Athlete, so seeding gives them a season's history.
        await updateForecasts(scope, { weeksBefore: SEASON_WEEKS - 1 })
        // Nor closes their Weeks, which matching does for a real Athlete.
        await closeWeeks(scope)
        // Today's again, so a first seeding judges each Goal Event's Limiter by the Weeks just closed.
        await updateForecasts(scope)
      })
    }
    outcomes[athlete.key] = seeded.outcome
  }
  return outcomes
}
