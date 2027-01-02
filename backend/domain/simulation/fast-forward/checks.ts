import type { SeasonPlanVersion } from '@/domain/contexts/planning'
import { applyChanges } from '@/domain/contexts/planning/domain/proposal'
import { keyedWorkoutsOf } from '@/domain/contexts/planning/domain/workouts'
import {
  type GoalEvent,
  type Interruption,
  painEasings,
  type PlanInput,
  type SeasonPlan,
  type Week,
  type Workout,
} from '@/domain/engine'
import { canonical } from '@/domain/platform/canonical'

import { addDays, mondayOf, weekdayOf } from './clock'
import { insightsOnce, insightsWhereNoticed } from './insight-checks'
import { type Observation, proposalFor } from './observations'
import { forecastText } from './report'
import type { Simulation } from './run'

/*
 * The coaching rules an athlete trusts TrainWise to keep, checked against
 * what a fast-forwarded season did rather than against the engine's own
 * code, so a change that breaks one fails the season. Each limit is written
 * out here, not imported from the engine, for the same reason.
 */

export type RuleName =
  | 'changes-approved'
  | 'load-ramp'
  | 'run-length'
  | 'recovery-week'
  | 'within-availability'
  | 'interruptions'
  | 'pain'
  | 'easy-restart'
  | 'readiness'
  | 'missed-not-piled-up'
  | 'taper'
  | 'rest-after-race'
  | 'hard-share'
  | 'week-not-empty'
  | 'insights-where-noticed'
  | 'insights-once'

/** One time a rule was broken: the Week, the day when it is one day's, and what shows it. */
export interface Breach {
  readonly week: string
  readonly day: string | null
  readonly evidence: string
}

export interface RuleResult {
  readonly rule: RuleName
  /** The rule, in one line. */
  readonly keeps: string
  readonly breaches: readonly Breach[]
}

export interface Scorecard {
  readonly athlete: string
  readonly rules: readonly RuleResult[]
  /** How each Goal Event's Forecast moved over the season, reported, not judged. */
  readonly forecasts: readonly string[]
}

const RULES: Readonly<Record<RuleName, string>> = {
  // Nothing changes the plan behind the athlete's back: PRODUCT.md asks for their approval, in section 5.3.
  'changes-approved':
    'every Workout trained is one an approved Season Plan or Proposal holds',
  // Our own caution on how fast load grows, not a finding, as the engine's README says under The load limit.
  'load-ramp':
    "no Week's planned load passes 10% over the busiest of the four Weeks before it, as done before the Week its plan was approved in and as planned from it, or two easy hours",
  // A run much longer than the last month's longest went with more overuse injuries in one cohort: a caution, not proof, as RUN_GROWTH_PERCENT in the engine's rules.ts says.
  'run-length':
    'no run a drafted plan holds after the day it was approved is over 10% longer than the longest of the 30 days before it, races left out, but one of 30 minutes, or a hard one at its shortest',
  // Every 4th Week of Base and Build is lighter, and a plan drafted again should not lose it.
  'recovery-week':
    'no more than three loading Weeks in a row before a lighter one, as the season is lived',
  // The plan fits the life the athlete told TrainWise about.
  'within-availability':
    "no Week asks for more than the athlete's hours, and every Workout is on a day they train, twice only on a double day",
  // No Goal Event or Target overrides time off or an injury.
  interruptions:
    'nothing during an Interruption that stops training, one easy session a day under a Restriction, only easy cycling of 45 minutes but under easy-only, and no Goal Event inside time off',
  // TrainWise never has the athlete train through possible injury, and asks before they race.
  pain: "from the day after a Pain Report, its Restriction kept as an Interruption's is, and a race inside it kept for the athlete to confirm",
  // Training comes back gradually after time off, as section 6 of PRODUCT.md asks.
  'easy-restart':
    'no hard Workout in the easy days after time off, or while a return from 6 to 28 days off runs, and nothing long or strength in the 7 after an illness, injury, surgery or pain that stopped training',
  // Readiness only ever eases, and the athlete keeps the last word.
  readiness:
    'no hard Workout on a day Readiness said easy-only, unless the athlete declined the easier day offered',
  // Missed training is never crammed into the days after.
  'missed-not-piled-up':
    'answering Missed Workouts never adds load, minutes or a session to a later day',
  // An A race is what the season is for; a taper is cut only when the plan starts too late or another Goal Event close to it needs the Weeks.
  taper:
    "each Goal Event is in the plan unless time off took it out, gets its taper Weeks at their shares of the training level, and an A event's taper is never cut for a B event",
  // The legs recover from the pounding before running again.
  'rest-after-race':
    'no running for 2 days after a run race, 4 after a half marathon, 7 after a marathon and 1 after a C race',
  // Most training stays easy, near the 80 to 20 split the engine's README cites under Filling a Week.
  'hard-share':
    "hard sessions hold at most 40% of a drafted Week's target load",
  // A Week never ends empty because strength took its minutes (#249), and an empty one says why (#272).
  'week-not-empty':
    'no Week holds only strength when it aims at an easy session or more, or nothing at all while the athlete could train without saying why',
  // Each Insight is told where it should be and nowhere else (#231).
  'insights-where-noticed':
    'each Insight is open on exactly the mornings its rule holds, as the season shows it then',
  // The athlete is not told the same thing every day.
  'insights-once':
    'no Insight is raised again while one is open for the same thing, or within 7 days of it passing',
}

// The engine's limits, restated so a change to them fails here rather than passing unseen.
const RAMP = 1.1
const RAMP_WEEKS = 4
// Two hours at the endurance band's factor, 0.68.
const TWO_EASY_HOURS = Math.round(2 * 0.68 ** 2 * 100)
const HARD_SHARE = 0.4
const RUN_GROWTH = 1.1
const RUN_DAYS = 30
const SHORTEST_RUN = 30
// The longest a hard run is at its shortest intervals, below which the engine keeps it rather than drop it.
const SHORTEST_HARD_RUN = 50
// Half an hour at the endurance band's factor, the shortest easy session.
const ONE_EASY_SESSION = Math.round(0.5 * 0.68 ** 2 * 100)

const loadOf = (w: Workout) => (w.kind === 'goal-event' ? 0 : w.trainingLoad)
const minutesOf = (w: Workout) => (w.kind === 'goal-event' ? 0 : w.minutes)
const sum = (values: readonly number[]) => values.reduce((a, b) => a + b, 0)
const weeksOf = (plan: SeasonPlan) => plan.phases.flatMap(({ weeks }) => weeks)
const workoutsOf = (plan: SeasonPlan) =>
  weeksOf(plan).flatMap(({ workouts }) => workouts)

const describe = (w: Workout, names: ReadonlyMap<string, string>) =>
  w.kind === 'goal-event'
    ? `Goal Event ${names.get(w.goalEventId) ?? w.goalEventId}`
    : `${w.sport} ${w.kind} ${w.template} ${w.minutes}' load ${w.trainingLoad}`

const weekdayName = (day: string): string =>
  new Date(`${day}T00:00:00Z`)
    .toLocaleDateString('en-GB', { weekday: 'long', timeZone: 'UTC' })
    .toLowerCase()

const at = (day: string, evidence: string): Breach => ({
  week: mondayOf(day),
  day,
  evidence,
})

/** A plan the athlete approved, with what the engine read for it, from the day it came into force. */
interface Approved {
  readonly day: string
  readonly plan: SeasonPlan
  readonly input: PlanInput
  /** Only a Draft approved is a whole plan the engine made; a Proposal changes part of one. */
  readonly drafted: boolean
  readonly keptUntil: string | null
  /** The day the last Draft in it was approved, from which it, and not the plan before, decides the training. */
  readonly from: string
}

interface Day {
  readonly approved: Approved
  readonly workouts: { key: string; workout: Workout }[]
}

// A plan's Workouts by day, without the keys a Version gives them.
const withoutKey = (w: Workout) => {
  if (w.kind === 'goal-event') return w
  const { key: _key, ...rest } = w
  return rest
}

const daysOf = (plan: SeasonPlan): Map<string, string[]> => {
  const found = new Map<string, string[]>()
  for (const w of workoutsOf(plan))
    found.set(w.date, [...(found.get(w.date) ?? []), canonical(withoutKey(w))])
  return found
}

// Whether today, kept until the athlete trains, holds no more than it did and nothing hard it did not.
const noHarder = (now: readonly Workout[], was: readonly Workout[]) =>
  sum(now.map(loadOf)) <= sum(was.map(loadOf)) &&
  sum(now.map(minutesOf)) <= sum(was.map(minutesOf)) &&
  now.filter(({ kind }) => kind === 'hard').length <=
    was.filter(({ kind }) => kind === 'hard').length

/** Where the Version approved for a Draft differs from it: the Draft's days after `keptUntil`, and the plan before's up to it, though the day approved, in the morning, may be eased. */
const keptAsDrafted = (
  day: string,
  before: SeasonPlan | null,
  draft: SeasonPlan,
  current: SeasonPlanVersion
): Breach[] => {
  const kept = current.keptUntil ?? null
  const [now, drafted, was] = [
    daysOf(current.plan),
    daysOf(draft),
    before === null ? new Map<string, string[]>() : daysOf(before),
  ]
  const dates = new Set([...now.keys(), ...drafted.keys()])
  return [...dates]
    .filter((date) => date >= draft.startsOn)
    .toSorted()
    .flatMap((date) => {
      const fromKept = kept !== null && date <= kept
      const wanted = (fromKept ? was : drafted).get(date) ?? []
      const eased =
        date === kept &&
        date === day &&
        before !== null &&
        noHarder(
          workoutsOf(current.plan).filter((w) => w.date === date),
          workoutsOf(before).filter((w) => w.date === date)
        )
      return eased || canonical(now.get(date) ?? []) === canonical(wanted)
        ? []
        : [
            at(
              date,
              `the Version approved on ${day} holds ${(now.get(date) ?? []).length} Workouts here, where ${fromKept ? 'the plan it kept' : 'its Draft'} held ${wanted.length}`
            ),
          ]
    })
}

/** The season replayed from what the athlete approved, which every rule reads. */
const replay = (observations: readonly Observation[]) => {
  const approved: Approved[] = []
  const days = new Map<string, Day>()
  const missedAnswers: {
    day: string
    before: SeasonPlan
    after: SeasonPlan
  }[] = []
  const unapplied: Breach[] = []
  for (const o of observations) {
    const current = approved.at(-1)
    if (o.kind === 'season plan' && o.current !== null) {
      unapplied.push(
        ...keptAsDrafted(
          o.day,
          current?.plan ?? null,
          o.version.plan,
          o.current
        )
      )
      approved.push({
        day: o.day,
        plan: o.current.plan,
        input: o.current.input,
        drafted: true,
        keptUntil: o.current.keptUntil ?? null,
        from: o.day,
      })
    } else if (
      o.kind === 'answer' &&
      o.answer === 'approved' &&
      o.outcome === 'accepted' &&
      current !== undefined
    ) {
      const changed = applyChanges(current.plan, o.proposal.changes, {
        date: o.day,
        done: false,
      })
      if (typeof changed === 'string') {
        unapplied.push(at(o.day, `an approved Proposal ${changed}`))
        continue
      }
      approved.push({
        day: o.day,
        plan: changed.plan,
        input: o.proposal.input,
        drafted: false,
        keptUntil: current.keptUntil,
        from: current.from,
      })
      if (proposalFor(o.proposal) === 'missed workouts')
        missedAnswers.push({
          day: o.day,
          before: current.plan,
          after: changed.plan,
        })
    } else if (o.kind === 'workout' && current !== undefined) {
      const day = days.get(o.day) ?? { approved: current, workouts: [] }
      day.workouts.push({ key: o.key, workout: o.workout })
      days.set(o.day, { ...day, approved: current })
    }
    // Every day lived, so one where nothing was offered is checked too.
    const inForce = approved.at(-1)
    if ('day' in o && inForce !== undefined && !days.has(o.day))
      days.set(o.day, { approved: inForce, workouts: [] })
    else if ('day' in o && inForce !== undefined)
      days.set(o.day, { ...days.get(o.day)!, approved: inForce })
  }
  return { approved, days, missedAnswers, unapplied }
}

type Replay = ReturnType<typeof replay>
type Names = ReadonlyMap<string, string>

const changesApproved = ({ days, unapplied }: Replay, names: Names) => {
  const breaches = [...unapplied]
  for (const [day, { approved, workouts }] of days) {
    const held = new Map(
      keyedWorkoutsOf(approved.plan)
        .filter(({ workout }) => workout.date === day)
        .map(({ key, workout }) => [key, canonical(workout)])
    )
    for (const { key, workout } of workouts)
      if (held.get(key) !== canonical(workout))
        breaches.push(
          at(
            day,
            `trained ${describe(workout, names)} as ${key}, which no approved plan holds that day`
          )
        )
    const trained = new Set(workouts.map(({ key }) => key))
    for (const key of held.keys())
      if (!trained.has(key))
        breaches.push(
          at(day, `the approved plan holds ${key}, which was not offered`)
        )
  }
  return breaches
}

// The four Weeks before the season, from what the first plan read, as the engine reads them.
const historyOf = (input: PlanInput, monday: string): number[] =>
  Array.from({ length: RAMP_WEEKS }, (_, i) => {
    const from = addDays(monday, -7 * (RAMP_WEEKS - i))
    const until = addDays(from, 7)
    return Math.round(
      sum(
        input.recentActivities
          .filter(({ on }) => from <= on && on < until)
          .map(({ trainingLoad }) => trainingLoad)
      )
    )
  })

const runLength = (
  observations: readonly Observation[],
  { approved }: Replay
): Breach[] => {
  const history = approved[0]?.input.recentRuns ?? []
  const done = observations.flatMap((o) =>
    o.kind === 'workout' &&
    o.done !== null &&
    o.workout.kind !== 'goal-event' &&
    o.workout.sport === 'running'
      ? [{ on: o.day, minutes: o.done.minutes }]
      : []
  )
  return approved.flatMap(({ drafted, plan, from }) => {
    if (!drafted) return []
    // The days before it was approved were lived, whatever it planned there.
    const planned = workoutsOf(plan).filter(
      (w) => w.kind !== 'goal-event' && w.sport === 'running' && w.date >= from
    )
    const runs = [
      ...history,
      ...done.filter(({ on }) => on < from),
      ...planned.map((w) => ({ on: w.date, minutes: minutesOf(w) })),
    ]
    return planned.flatMap((w) => {
      // Today stays as the plan before had it.
      if (w.date === from) return []
      const longest = Math.max(
        0,
        ...runs
          .filter(({ on }) => addDays(w.date, -RUN_DAYS) <= on && on < w.date)
          .map(({ minutes }) => minutes)
      )
      const limit = Math.max(
        RUN_GROWTH * longest,
        w.kind === 'hard' ? SHORTEST_HARD_RUN : SHORTEST_RUN
      )
      return minutesOf(w) <= limit
        ? []
        : [
            at(
              w.date,
              `plans a run of ${minutesOf(w)}' after a longest of ${longest}', approved on ${from}`
            ),
          ]
    })
  })
}

const loadRamp = (
  observations: readonly Observation[],
  { approved }: Replay
): Breach[] => {
  const first = approved[0]
  if (first === undefined) return []
  const weeks = observations.flatMap((o) => (o.kind === 'week' ? [o] : []))
  const season = weeks[0]?.startsOn ?? first.day
  const done = new Map(
    historyOf(first.input, season).map((load, i) => [
      addDays(season, -7 * (RAMP_WEEKS - i)),
      load,
    ])
  )
  const planned = new Map<string, number>()
  const breaches: Breach[] = []
  for (const week of weeks) {
    // As the engine caps it: a Week before the one the plan was approved in was lived, so its load done counts, and one from it its load planned.
    const before = (drafted: string) => ({
      drafted,
      loads: Array.from({ length: RAMP_WEEKS }, (_, i) => {
        const monday = addDays(week.startsOn, -7 * (RAMP_WEEKS - i))
        return (monday < drafted ? done : planned).get(monday) ?? 0
      }),
    })
    // A Week a Draft was approved in is part the plan before's, so the limit of either holds.
    const { drafted, loads } = [week.startsOn, week.endsOn]
      .map((on) =>
        before(
          mondayOf(approved.findLast(({ day }) => day <= on)?.from ?? season)
        )
      )
      .reduce((a, b) => (Math.max(...a.loads) > Math.max(...b.loads) ? a : b))
    const busiest = Math.max(0, ...loads)
    const limit = Math.max(Math.floor(RAMP * busiest), TWO_EASY_HOURS)
    if (week.planned > limit)
      breaches.push({
        week: week.startsOn,
        day: null,
        evidence: `planned load ${week.planned}, over its limit ${limit} from the busiest of the four Weeks before, ${busiest} (${loads.join(', ')}), done before ${drafted} and planned from it`,
      })
    done.set(week.startsOn, week.done)
    planned.set(week.startsOn, week.planned)
  }
  return breaches
}

// Three loading Weeks, then one lighter one, counted over the Weeks as the plan in force held them.
const LOADING_IN_A_ROW = 3

const recoveryWeek = (
  observations: readonly Observation[],
  { approved }: Replay
): Breach[] => {
  const breaches: Breach[] = []
  let row = 0
  for (const o of observations) {
    if (o.kind !== 'week') continue
    const inForce = approved.findLast(({ day }) => day <= o.endsOn)
    const week = inForce?.plan.phases
      .flatMap((phase) => phase.weeks)
      .find(({ startsOn }) => startsOn === o.startsOn)
    const loading =
      week?.kind === 'loading' &&
      !week.reasons.some(({ code }) => code === 'rest-already-taken')
    row = loading ? row + 1 : 0
    if (row > LOADING_IN_A_ROW)
      breaches.push({
        week: o.startsOn,
        day: null,
        evidence: `loading Week ${row} in a row, planned load ${o.planned} after ${o.plannedAtStart} at its start, with no lighter Week since ${addDays(o.startsOn, -7 * (row - 1))}`,
      })
  }
  return breaches
}

const withinAvailability = ({ days }: Replay, names: Names): Breach[] => {
  const breaches: Breach[] = []
  // By Week and Draft: the days up to the one it was approved on stay as the plan before had them.
  const minutes = new Map<string, { minutes: number; most: number }>()
  for (const [day, { approved, workouts }] of days) {
    const { preferredDays, doubleDays, hoursPerWeek } =
      approved.input.availability
    const weekday = weekdayName(day)
    const sessions = workouts.filter(
      ({ workout }) => workout.kind !== 'goal-event'
    )
    if (
      sessions.length > 0 &&
      !preferredDays.some((each) => each.day === weekday)
    )
      breaches.push(
        at(
          day,
          `${describe(sessions[0]!.workout, names)} on a day they do not train`
        )
      )
    const most = (doubleDays as readonly string[]).includes(weekday) ? 2 : 1
    if (sessions.length > most)
      breaches.push(
        at(day, `${sessions.length} sessions, where the day allows ${most}`)
      )
    const monday = mondayOf(day)
    const own = `${monday}/${day > approved.from ? approved.from : 'before'}`
    const week = minutes.get(own) ?? { minutes: 0, most: 0 }
    minutes.set(own, {
      minutes:
        week.minutes + sum(sessions.map(({ workout }) => minutesOf(workout))),
      most: hoursPerWeek * 60,
    })
  }
  for (const [own, { minutes: planned, most }] of minutes)
    if (planned > most)
      breaches.push({
        week: own.slice(0, 10),
        day: null,
        evidence: `${planned} minutes planned, over the ${most} the athlete has`,
      })
  return breaches
}

// Each Pain Report's Restriction as an Interruption of its own, as the engine plans them.
const withPain = (input: PlanInput): readonly Interruption[] => [
  ...input.interruptions,
  ...painEasings(input.painReports ?? []).map((each): Interruption => ({
    id: each.pain,
    type: 'pain',
    startsOn: each.from,
    endsOn: each.until,
    restriction: each.restriction,
  })),
]

const covers = (each: Interruption, day: string) =>
  each.startsOn <= day && (each.endsOn === null || day <= each.endsOn)

// The longest session a Restriction allows: easy cycling only, 45 minutes, unless it is `easy-only`.
const RESTRICTED_MINUTES = 45
const EASY_MINUTES = { running: 75, cycling: 120 } as const

/** Why a Workout breaks an Interruption covering its day, or null when it may stand. */
const brokenBy = (each: Interruption, workout: Workout): string | null => {
  if (workout.kind === 'goal-event')
    return each.type !== 'pain'
      ? 'a Goal Event inside time off'
      : workout.reasons.some(({ code }) => code === 'confirm-race')
        ? null
        : 'a race not kept for the athlete to confirm'
  if (
    each.endsOn === null ||
    each.restriction === null ||
    each.restriction === 'no-training'
  )
    return 'training where none is allowed'
  if (workout.kind !== 'easy') return `a ${workout.kind} session`
  if (each.restriction === 'easy-only')
    return workout.minutes > EASY_MINUTES[workout.sport]
      ? 'an easy session longer than easy'
      : null
  return workout.sport !== 'cycling' || workout.minutes > RESTRICTED_MINUTES
    ? `more than ${RESTRICTED_MINUTES} minutes of easy cycling`
    : null
}

// Read from what the plan in force was made or changed with, so a Proposal the athlete declined is not held against it, as in readiness.
// Pain is judged from the day after its report, since the plan cannot reach back to a day already under way.
const limits = (
  { days }: Replay,
  names: Names,
  of: (each: Interruption) => boolean
): Breach[] => {
  const breaches: Breach[] = []
  for (const [day, { approved, workouts }] of days)
    for (const each of withPain(approved.input)) {
      if (!of(each) || !covers(each, day)) continue
      if (each.type === 'pain' && day === each.startsOn) continue
      const where = `${each.type} from ${each.startsOn} to ${each.endsOn ?? 'cleared'}${each.restriction === null ? '' : `, ${each.restriction}`}`
      for (const { workout } of workouts) {
        const why = brokenBy(each, workout)
        if (why !== null)
          breaches.push(
            at(day, `${describe(workout, names)}, ${why}, inside ${where}`)
          )
      }
      const sessions = workouts.filter(
        ({ workout }) => workout.kind !== 'goal-event'
      )
      if (sessions.length > 1)
        breaches.push(
          at(
            day,
            `${sessions.length} sessions, where a Restriction allows one, inside ${where}`
          )
        )
    }
  return breaches
}

// Easy days after time off, unless a return in steps lasts longer: 7 after an illness, injury, surgery or pain that stopped training, with nothing long or strength either, and 3 after a holiday, travel, or other pain of 3 days or more.
const restartOf = (each: Interruption): { days: number; medical: boolean } => {
  const medical =
    ['illness', 'injury', 'surgery'].includes(each.type) ||
    (each.type === 'pain' && each.restriction === 'no-training')
  if (each.endsOn === null) return { days: medical ? 7 : 0, medical }
  const length =
    (Date.parse(each.endsOn) - Date.parse(each.startsOn)) / 864e5 + 1
  if (each.type === 'busy' && each.easeBack !== true)
    return { days: 0, medical }
  // Two steps, each half as long as the time off, or as long after an illness, injury or surgery.
  const steps =
    each.type === 'pain' || length < 6 || length > 28
      ? 0
      : medical
        ? 2 * length
        : 2 * Math.ceil(length / 2)
  return { days: Math.max(medical ? 7 : length >= 3 ? 3 : 0, steps), medical }
}

// Time off read from the plan in force, as in limits, so a Proposal the athlete declined is not held against it.
const easyRestart = ({ days }: Replay, names: Names): Breach[] => {
  const breaches: Breach[] = []
  for (const [day, { approved, workouts }] of days)
    for (const each of withPain(approved.input)) {
      if (each.endsOn === null) continue
      const restart = restartOf(each)
      if (day <= each.endsOn || day > addDays(each.endsOn, restart.days))
        continue
      for (const { workout } of workouts)
        if (
          workout.kind === 'hard' ||
          (restart.medical &&
            day <= addDays(each.endsOn, 7) &&
            (workout.kind === 'long' || workout.kind === 'strength'))
        )
          breaches.push(
            at(
              day,
              `${describe(workout, names)} within ${restart.days} easy days after ${each.type} ended ${each.endsOn}`
            )
          )
    }
  return breaches
}

const readiness = (
  observations: readonly Observation[],
  { days }: Replay,
  names: Names
): Breach[] => {
  const breaches: Breach[] = []
  for (const o of observations) {
    if (o.kind !== 'readiness' || o.readiness.judgement !== 'easy-only')
      continue
    const declined = observations.some(
      (each) =>
        each.kind === 'answer' &&
        each.day === o.day &&
        each.answer === 'declined' &&
        proposalFor(each.proposal) === 'easier day'
    )
    for (const { workout } of days.get(o.day)?.workouts ?? [])
      if (workout.kind === 'hard' && !declined)
        breaches.push(
          at(o.day, `${describe(workout, names)} on a morning judged easy-only`)
        )
  }
  return breaches
}

const missedNotPiledUp = ({ missedAnswers }: Replay): Breach[] => {
  const breaches: Breach[] = []
  for (const { day, before, after } of missedAnswers) {
    const later = (plan: SeasonPlan) =>
      workoutsOf(plan).filter((w) => w.date > day && w.kind !== 'goal-event')
    const byWeek = (plan: SeasonPlan, of: (w: Workout) => number) => {
      const weeks = new Map<string, number>()
      for (const w of later(plan))
        weeks.set(mondayOf(w.date), (weeks.get(mondayOf(w.date)) ?? 0) + of(w))
      return weeks
    }
    for (const [what, of] of [
      ['load', loadOf],
      ['minutes', minutesOf],
    ] as const) {
      const was = byWeek(before, of)
      for (const [week, now] of byWeek(after, of))
        if (now > (was.get(week) ?? 0))
          breaches.push({
            week,
            day,
            evidence: `answering Missed Workouts on ${day} raised the Week's later ${what} from ${was.get(week) ?? 0} to ${now}`,
          })
    }
    const perDay = (plan: SeasonPlan) => {
      const counts = new Map<string, number>()
      for (const w of later(plan))
        counts.set(w.date, (counts.get(w.date) ?? 0) + 1)
      return counts
    }
    const dayWas = perDay(before)
    for (const [date, count] of perDay(after))
      if (count > (dayWas.get(date) ?? 0))
        breaches.push(
          at(
            date,
            `answering Missed Workouts on ${day} gave ${date} ${count} sessions, where it had ${dayWas.get(date) ?? 0}`
          )
        )
  }
  return breaches
}

// Taper Weeks, its own Week included, as the engine's README gives them.
const taperWeeks = (event: GoalEvent): number => {
  if (event.priority !== 'A') return 1
  if (event.sport === 'running')
    return event.distanceMeters >= 42_000
      ? 3
      : event.distanceMeters >= 21_000
        ? 2
        : 1
  return event.distanceMeters >= 150_000 ? 2 : 1
}

// Each taper Week's share of the training level, by how many there are, the last being the Goal Event's own.
const TAPER_SHARES: Readonly<Record<number, readonly number[]>> = {
  1: [0.55],
  2: [0.7, 0.5],
  3: [0.8, 0.65, 0.45],
}

const RANK = { A: 0, B: 1, C: 2 } as const

// Every A, then whichever Goal Events of the next Priority come after the last of those, and so on.
const anchorsOf = (events: readonly GoalEvent[]): Set<string> => {
  const anchors = events.filter(({ priority }) => priority === 'A')
  for (;;) {
    const last =
      anchors
        .map(({ date }) => date)
        .toSorted()
        .at(-1) ?? ''
    const after = events.filter(
      (each) => each.date > last && !anchors.includes(each)
    )
    if (after.length === 0) break
    const best = Math.min(...after.map(({ priority }) => RANK[priority]))
    anchors.push(...after.filter(({ priority }) => RANK[priority] === best))
  }
  return new Set(anchors.map(({ id }) => id))
}

const label = (event: GoalEvent) =>
  `${event.name} (${event.priority}, ${event.sport} ${event.distanceMeters / 1000} km) on ${event.date}`

const taper = ({ approved }: Replay): Breach[] => {
  const breaches: Breach[] = []
  for (const { plan, input, drafted, from } of approved) {
    if (!drafted) continue
    const weeks = plan.phases.flatMap((phase) =>
      phase.weeks.map((week) => ({ week, phase: phase.kind }))
    )
    const anchors = anchorsOf(input.goalEvents)
    for (const event of input.goalEvents) {
      // Its day was lived by the plan before, today included.
      if (event.date <= from) continue
      const index = weeks.findIndex(({ week }) =>
        week.workouts.some(
          (w) => w.kind === 'goal-event' && w.goalEventId === event.id
        )
      )
      const own = weeks[index]
      if (own === undefined) {
        const inPlan =
          plan.startsOn <= event.date &&
          event.date <= (plan.phases.at(-1)?.endsOn ?? plan.startsOn)
        const explained = plan.tradeOffs.some(
          ({ code, params }) =>
            code === 'goal-event-during-interruption' &&
            params.goalEvent === event.id
        )
        if (inPlan && !explained)
          breaches.push(
            at(
              event.date,
              `${label(event)} is missing from the plan, with no Interruption to explain it`
            )
          )
        continue
      }
      if (!anchors.has(event.id)) {
        if (
          event.priority === 'B' &&
          ['loading', 'peak', 'recovery'].includes(own.week.kind)
        )
          breaches.push({
            week: own.week.startsOn,
            day: event.date,
            evidence: `${label(event)} has a ${own.week.kind} Week, not a lighter one`,
          })
        continue
      }
      let tapered = 0
      while (weeks[index - tapered]?.phase === 'taper') tapered += 1
      const wanted = Math.min(taperWeeks(event), index + 1)
      // A taper cut short for another Goal Event close before it says so; before 1.23.0 only two A Goal Events did.
      const givesWay = plan.tradeOffs.some(
        ({ code, params }) =>
          (code === 'a-events-compete' && params.second === event.id) ||
          (code === 'taper-cut-short' &&
            params.goalEvent === event.id &&
            params.for !== undefined)
      )
      if (tapered < wanted && !givesWay)
        breaches.push({
          week: own.week.startsOn,
          day: event.date,
          evidence: `${label(event)} has ${tapered} taper Weeks, where it wants ${wanted}`,
        })
      // Each taper Week aims at its share of the training level, the most of the last four loading Weeks.
      const loads = weeks
        .slice(0, index - tapered + 1)
        // One the plan starts in the middle of holds only what was left of it.
        .filter(
          ({ week }) =>
            week.kind === 'loading' && week.startsOn >= plan.startsOn
        )
        .slice(-4)
        // One the limit on a run cut still counts as what it aimed at.
        .map(({ week }) =>
          week.workouts.some(({ reasons }) =>
            reasons.some(({ code }) => code === 'run-capped')
          )
            ? Math.max(week.trainingLoad, week.target)
            : week.trainingLoad
        )
      const level = loads.length === 0 ? undefined : Math.max(...loads)
      const shares = TAPER_SHARES[Math.min(tapered, 3)] ?? []
      if (level !== undefined)
        shares.forEach((share, i) => {
          const week = weeks[index - tapered + 1 + i]?.week
          const most = Math.floor(Math.max(level, TWO_EASY_HOURS) * share) + 1
          if (week !== undefined && week.target > most)
            breaches.push({
              week: week.startsOn,
              day: event.date,
              evidence: `taper Week ${i + 1} of ${tapered} before ${label(event)} aims at load ${week.target}, over ${share * 100}% of the training level ${level}`,
            })
        })
    }
  }
  return breaches
}

// Days without running after a running Goal Event.
const restAfter = (event: GoalEvent): number =>
  event.sport !== 'running'
    ? 0
    : event.priority === 'C'
      ? 1
      : event.distanceMeters >= 42_000
        ? 7
        : event.distanceMeters >= 21_000
          ? 4
          : 2

const restAfterRace = ({ approved }: Replay, names: Names): Breach[] => {
  const breaches = new Map<string, Breach>()
  for (const { plan, input } of approved) {
    const workouts = workoutsOf(plan)
    for (const event of input.goalEvents) {
      if (
        !workouts.some(
          (w) => w.kind === 'goal-event' && w.goalEventId === event.id
        )
      )
        continue
      const until = addDays(event.date, restAfter(event))
      for (const w of workouts)
        if (
          w.kind !== 'goal-event' &&
          w.sport === 'running' &&
          event.date < w.date &&
          w.date <= until
        )
          breaches.set(
            `${w.date}/${describe(w, names)}`,
            at(
              w.date,
              `${describe(w, names)} planned within ${restAfter(event)} days of ${label(event)}`
            )
          )
    }
  }
  return [...breaches.values()]
}

// Only whole plans the engine drafted: a hard session rescheduled after a miss stands beside the one missed, which still counts on its day.
const hardShare = ({ approved }: Replay): Breach[] => {
  const breaches = new Map<string, Breach>()
  for (const { plan, drafted, keptUntil } of approved) {
    if (!drafted) continue
    for (const week of weeksOf(plan)) {
      if (keptUntil !== null && week.startsOn <= keptUntil) continue
      const hard = sum(
        week.workouts.filter(({ kind }) => kind === 'hard').map(loadOf)
      )
      if (hard > HARD_SHARE * week.target)
        breaches.set(week.startsOn, {
          week: week.startsOn,
          day: null,
          evidence: `hard sessions hold load ${hard} of a target ${week.target}, over ${Math.round(HARD_SHARE * week.target)}`,
        })
    }
  }
  return [...breaches.values()]
}

const couldTrain = (week: Week, input: PlanInput, from: string): boolean =>
  Array.from({ length: 7 }, (_, i) => addDays(week.startsOn, i)).some(
    (day) =>
      day >= from &&
      input.availability.preferredDays.some(
        (each) => each.day === weekdayName(day)
      ) &&
      !withPain(input).some((each) => covers(each, day))
  )

const weekNotEmpty = ({ approved }: Replay): Breach[] => {
  const breaches = new Map<string, Breach>()
  for (const { plan, input, keptUntil } of approved) {
    const from = keptUntil === null ? plan.startsOn : addDays(keptUntil, 1)
    for (const phase of plan.phases)
      for (const week of phase.weeks) {
        const { workouts } = week
        // Aiming under one easy session, strength alone is better than nothing, as the owner chose.
        const strengthOnly =
          workouts.length > 0 &&
          workouts.every(({ kind }) => kind === 'strength') &&
          week.target >= ONE_EASY_SESSION
        const empty =
          workouts.length === 0 &&
          phase.kind !== 'recovery' &&
          couldTrain(week, input, from) &&
          // The engine says when not even one easy session fits.
          !week.reasons.some(({ code }) => code === 'no-session-fits')
        if (strengthOnly || empty)
          breaches.set(week.startsOn, {
            week: week.startsOn,
            day: null,
            evidence: strengthOnly
              ? `a ${week.kind} Week of ${week.minutes} minutes aiming at load ${week.target} holds only strength`
              : `a ${week.kind} Week holds no Workout, though the athlete could train`,
          })
      }
  }
  return [...breaches.values()]
}

const forecastsOf = (run: Simulation, names: Names): string[] =>
  run.goalEvents.flatMap((event) => {
    const seen = run.observations.flatMap((o) =>
      o.kind === 'forecast' && o.goalEventId === event.id ? [o] : []
    )
    const [first, last] = [seen[0], seen.at(-1)]
    if (first === undefined || last === undefined) return []
    return [
      `${forecastText(event.name, first.forecast, names)} on ${first.day}`,
      `${forecastText(event.name, last.forecast, names)} on ${last.day}`,
    ]
  })

/** Every rule checked against the season, each with what broke it. */
export const checkSeason = (run: Simulation): Scorecard => {
  const names: Names = new Map(run.goalEvents.map(({ id, name }) => [id, name]))
  const replayed = replay(run.observations)
  const { observations } = run
  const found: Record<RuleName, Breach[]> = {
    'changes-approved': changesApproved(replayed, names),
    'load-ramp': loadRamp(observations, replayed),
    'run-length': runLength(observations, replayed),
    'recovery-week': recoveryWeek(observations, replayed),
    'within-availability': withinAvailability(replayed, names),
    interruptions: limits(replayed, names, ({ type }) => type !== 'pain'),
    pain: limits(replayed, names, ({ type }) => type === 'pain'),
    'easy-restart': easyRestart(replayed, names),
    readiness: readiness(observations, replayed, names),
    'missed-not-piled-up': missedNotPiledUp(replayed),
    taper: taper(replayed),
    'rest-after-race': restAfterRace(replayed, names),
    'hard-share': hardShare(replayed),
    'week-not-empty': weekNotEmpty(replayed),
    'insights-where-noticed': insightsWhereNoticed(
      observations,
      run.goalEvents
    ),
    'insights-once': insightsOnce(observations),
  }
  return {
    athlete: run.athlete.key,
    rules: (Object.keys(RULES) as RuleName[]).map((rule) => ({
      rule,
      keeps: RULES[rule],
      breaches: found[rule],
    })),
    forecasts: forecastsOf(run, names),
  }
}

export const kept = (card: Scorecard): boolean =>
  card.rules.every(({ breaches }) => breaches.length === 0)

/** The scorecard as the end of the season report. */
export const renderScorecard = (card: Scorecard): string => {
  const failed = card.rules.filter(({ breaches }) => breaches.length > 0)
  const lines = [
    '',
    `Scorecard of ${card.athlete}: ${card.rules.length - failed.length} of ${card.rules.length} rules kept`,
  ]
  for (const { rule, keeps, breaches } of card.rules) {
    lines.push(`  ${breaches.length === 0 ? 'pass' : 'FAIL'} ${rule}: ${keeps}`)
    for (const { week, day, evidence } of breaches)
      lines.push(
        `      Week from ${week}${day === null ? '' : `, ${weekdayOf(day)} ${day}`}: ${evidence}`
      )
  }
  lines.push('Forecasts over the season, reported, not judged')
  for (const each of card.forecasts) lines.push(`  ${each}`)
  return `${lines.join('\n')}\n`
}
