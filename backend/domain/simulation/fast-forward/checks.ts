import { applyChanges } from '@/domain/contexts/planning/domain/proposal'
import { keyedWorkoutsOf } from '@/domain/contexts/planning/domain/workouts'
import {
  type GoalEvent,
  painEasings,
  type PlanInput,
  type SeasonPlan,
  type Week,
  type Workout,
} from '@/domain/engine'
import { canonical } from '@/domain/platform/canonical'

import { addDays, mondayOf, weekdayOf } from './clock'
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
  | 'recovery-week'
  | 'within-availability'
  | 'interruptions'
  | 'pain'
  | 'readiness'
  | 'missed-not-piled-up'
  | 'taper'
  | 'rest-after-race'
  | 'hard-share'
  | 'week-not-empty'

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
  'changes-approved':
    'every Workout trained is one an approved Season Plan or Proposal holds',
  'load-ramp':
    "no Week's planned load passes 10% over the busiest of the four Weeks before it, or two easy hours",
  'recovery-week':
    'no more than three loading Weeks in a row before a lighter one, as the season is lived',
  'within-availability':
    "no Week asks for more than the athlete's hours, and every Workout is on a day they train, twice only on a double day",
  interruptions:
    'nothing during an Interruption that stops training, and only easy sessions under a Restriction',
  pain: 'no hard, long or strength Workout from the day after a Pain Report while its Restriction runs, and a race inside it is kept for the athlete to confirm',
  readiness:
    'no hard Workout on a day Readiness said easy-only, unless the athlete declined the easier day offered',
  'missed-not-piled-up':
    'answering Missed Workouts never adds load, minutes or a session to a later day',
  taper:
    "each Goal Event gets its taper, and an A event's is never cut for a B event",
  'rest-after-race':
    'no running for 2 days after a run race, 4 after a half marathon, 7 after a marathon and 1 after a C race',
  'hard-share':
    "hard sessions hold at most 40% of a drafted Week's target load",
  'week-not-empty':
    'no Week holds only strength, or nothing at all while the athlete could train',
}

// The engine's limits, restated so a change to them fails here rather than passing unseen.
const RAMP = 1.1
const RAMP_WEEKS = 4
// Two hours at the endurance band's factor, 0.68.
const TWO_EASY_HOURS = Math.round(2 * 0.68 ** 2 * 100)
const HARD_SHARE = 0.4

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
}

interface Day {
  readonly approved: Approved
  readonly workouts: { key: string; workout: Workout }[]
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
    if (o.kind === 'season plan' && o.current !== null)
      approved.push({
        day: o.day,
        plan: o.current.plan,
        input: o.current.input,
        drafted: true,
        keptUntil: o.current.keptUntil ?? null,
      })
    else if (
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
        keptUntil: null,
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

const loadRamp = (
  observations: readonly Observation[],
  { approved }: Replay
): Breach[] => {
  const first = approved[0]
  if (first === undefined) return []
  const weeks = observations.flatMap((o) => (o.kind === 'week' ? [o] : []))
  const loads = historyOf(first.input, weeks[0]?.startsOn ?? first.day)
  const breaches: Breach[] = []
  for (const week of weeks) {
    const busiest = Math.max(0, ...loads.slice(-RAMP_WEEKS))
    const limit = Math.max(Math.floor(RAMP * busiest), TWO_EASY_HOURS)
    if (week.planned > limit)
      breaches.push({
        week: week.startsOn,
        day: null,
        evidence: `planned load ${week.planned}, over its limit ${limit} from the busiest of the four Weeks before, ${busiest} (${loads.slice(-RAMP_WEEKS).join(', ')})`,
      })
    loads.push(week.planned)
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
    const week = minutes.get(monday) ?? { minutes: 0, most: 0 }
    minutes.set(monday, {
      minutes:
        week.minutes + sum(sessions.map(({ workout }) => minutesOf(workout))),
      most: hoursPerWeek * 60,
    })
  }
  for (const [week, { minutes: planned, most }] of minutes)
    if (planned > most)
      breaches.push({
        week,
        day: null,
        evidence: `${planned} minutes planned, over the ${most} the athlete has`,
      })
  return breaches
}

const interruptions = ({ days }: Replay, names: Names): Breach[] => {
  const breaches: Breach[] = []
  for (const [day, { approved, workouts }] of days)
    for (const each of approved.input.interruptions) {
      if (day < each.startsOn || (each.endsOn !== null && day > each.endsOn))
        continue
      const stops =
        each.endsOn === null ||
        each.restriction === null ||
        each.restriction === 'no-training'
      for (const { workout } of workouts) {
        const broken =
          workout.kind === 'goal-event'
            ? each.type !== 'pain'
            : stops || workout.kind !== 'easy'
        if (broken)
          breaches.push(
            at(
              day,
              `${describe(workout, names)} inside ${each.type} from ${each.startsOn} to ${each.endsOn ?? 'cleared'}${each.restriction === null ? '' : `, ${each.restriction}`}`
            )
          )
      }
    }
  return breaches
}

const pain = ({ days }: Replay, names: Names): Breach[] => {
  const breaches: Breach[] = []
  for (const [day, { approved, workouts }] of days)
    for (const easing of painEasings(approved.input.painReports ?? [])) {
      if (day <= easing.from || day > easing.until) continue
      for (const { workout } of workouts) {
        const broken =
          workout.kind === 'goal-event'
            ? !workout.reasons.some(({ code }) => code === 'confirm-race')
            : workout.kind !== 'easy'
        if (broken)
          breaches.push(
            at(
              day,
              `${describe(workout, names)}${workout.kind === 'goal-event' ? ' not kept for the athlete to confirm' : ''}, under ${easing.restriction} for pain reported ${easing.from}, until ${easing.until}`
            )
          )
      }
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
  for (const { plan, input, drafted } of approved) {
    if (!drafted) continue
    const weeks = plan.phases.flatMap((phase) =>
      phase.weeks.map((week) => ({ week, phase: phase.kind }))
    )
    const anchors = anchorsOf(input.goalEvents)
    for (const event of input.goalEvents) {
      const index = weeks.findIndex(({ week }) =>
        week.workouts.some(
          (w) => w.kind === 'goal-event' && w.goalEventId === event.id
        )
      )
      const own = weeks[index]
      if (own === undefined) continue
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
      const competes = plan.tradeOffs.some(
        ({ code, params }) =>
          code === 'a-events-compete' && params.second === event.id
      )
      if (tapered < wanted && !competes)
        breaches.push({
          week: own.week.startsOn,
          day: event.date,
          evidence: `${label(event)} has ${tapered} taper Weeks, where it wants ${wanted}`,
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
      !input.interruptions.some(
        (each) =>
          each.startsOn <= day && (each.endsOn === null || day <= each.endsOn)
      )
  )

const weekNotEmpty = ({ approved }: Replay): Breach[] => {
  const breaches = new Map<string, Breach>()
  for (const { plan, input, keptUntil } of approved) {
    const from = keptUntil === null ? plan.startsOn : addDays(keptUntil, 1)
    for (const phase of plan.phases)
      for (const week of phase.weeks) {
        const { workouts } = week
        const strengthOnly =
          workouts.length > 0 &&
          workouts.every(({ kind }) => kind === 'strength')
        const empty =
          workouts.length === 0 &&
          phase.kind !== 'recovery' &&
          couldTrain(week, input, from)
        if (strengthOnly || empty)
          breaches.set(week.startsOn, {
            week: week.startsOn,
            day: null,
            evidence: strengthOnly
              ? `a ${week.kind} Week of ${week.minutes} minutes holds only strength`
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
    'recovery-week': recoveryWeek(observations, replayed),
    'within-availability': withinAvailability(replayed, names),
    interruptions: interruptions(replayed, names),
    pain: pain(replayed, names),
    readiness: readiness(observations, replayed, names),
    'missed-not-piled-up': missedNotPiledUp(replayed),
    taper: taper(replayed),
    'rest-after-race': restAfterRace(replayed, names),
    'hard-share': hardShare(replayed),
    'week-not-empty': weekNotEmpty(replayed),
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
