import { byText, type Day, dayNumber, dayOf } from './days'
import type {
  EnduranceSport,
  Interruption,
  PainArea,
  PainReport,
  PainSeverity,
  PlanInput,
  Restriction,
} from './inputs'
import { BANDS, loadOf } from './intensity'
import {
  type EnduranceWorkout,
  type Reason,
  reason,
  type SeasonPlan,
  type Workout,
} from './plan'
import {
  EASY_MOST_MINUTES,
  isMedical,
  RESTRICTED_MOST_MINUTES,
  restartDays,
} from './rules'
import { asTemplate } from './strength-session'
import { targetsFor } from './targets'
import type { TemplateName } from './templates'
import { noHeavier } from './today'

/*
 * A Pain Report becomes a Restriction on the coming days by a fixed rule, so
 * no model decides what is safe. The places, severities and days are our
 * conservative defaults, from no single source, until the owner revisits them.
 */

/** Where running loads what hurts, so moderate pain there rules running out. */
const RUNNING_LOADS: readonly PainArea[] = [
  'foot-ankle',
  'shin-calf',
  'knee',
  'thigh',
  'hip',
]

/** Days a Restriction from pain lasts, the day of the report included. */
const DAYS: Readonly<Record<PainSeverity, number>> = {
  mild: 3,
  moderate: 5,
  severe: 7,
}

/** Pain reported again this many days after it began, each report at most this many days after the one before, stops training like severe pain. */
const PERSISTS_DAYS = 7

const STRICTNESS: readonly Restriction[] = [
  'easy-only',
  'no-running',
  'easy-cycling-only',
  'no-training',
]

export const strictness = (restriction: Restriction) =>
  STRICTNESS.indexOf(restriction)

/** What one Pain Report limits, from its own day, and whether it says to stop and see a professional. */
export interface PainEasing {
  readonly pain: string
  readonly restriction: Restriction
  readonly from: Day
  readonly until: Day
  /** Always with `no-training`: stop, and have a professional look at it. */
  readonly seeAProfessional: boolean
  /** The earlier Pain Report whose stricter Restriction this one carries on, rather than lifting it. */
  readonly lengthens: string | null
}

const stops = (report: PainReport): boolean =>
  report.severity === 'severe' ||
  report.changesMovement ||
  report.area === 'chest'

const ownRestriction = (report: PainReport): Restriction => {
  if (stops(report)) return 'no-training'
  if (report.severity === 'moderate' && RUNNING_LOADS.includes(report.area))
    return 'no-running'
  return 'easy-only'
}

/**
 * Each Pain Report's Restriction, oldest first. Pain reported again while an
 * earlier Restriction still runs carries the stricter one on for its own
 * days, so reporting it again lengthens a Restriction and never lifts it.
 */
export const painEasings = (reports: readonly PainReport[]): PainEasing[] => {
  const easings: PainEasing[] = []
  let began = 0
  let last = Number.NEGATIVE_INFINITY
  const ordered = reports.toSorted(
    (a, b) => byText(a.reportedOn, b.reportedOn) || byText(a.id, b.id)
  )
  for (const report of ordered) {
    const n = dayNumber(report.reportedOn)
    const ongoing = easings.filter(
      (each) => dayNumber(each.from) <= n && n <= dayNumber(each.until)
    )
    // Every few days for a week is pain that lasts, even when each Restriction ran out before the next report.
    if (n - last > PERSISTS_DAYS) began = n
    last = n
    const own =
      n - began >= PERSISTS_DAYS ? 'no-training' : ownRestriction(report)
    const strictest = ongoing
      .toSorted((a, b) => strictness(b.restriction) - strictness(a.restriction))
      .at(0)
    const carried =
      strictest !== undefined &&
      strictness(strictest.restriction) > strictness(own)
        ? strictest
        : null
    const restriction = carried?.restriction ?? own
    const stopping = restriction === 'no-training'
    easings.push({
      pain: report.id,
      restriction,
      from: report.reportedOn,
      until: dayOf(n + (stopping ? DAYS.severe : DAYS[report.severity]) - 1),
      seeAProfessional: stopping,
      lengthens: carried?.pain ?? null,
    })
  }
  return easings
}

/**
 * The input with each Pain Report's Restriction as an Interruption of its
 * own, so every rule that keeps an Interruption keeps it too, and no Goal
 * Event or Target can loosen it. Its easy days after follow a holiday's.
 */
export const withPain = (input: PlanInput): PlanInput => {
  const reports = input.painReports ?? []
  if (reports.length === 0) return input
  return {
    ...input,
    painReports: [],
    interruptions: [
      ...input.interruptions,
      ...painEasings(reports).map((each): Interruption => ({
        id: each.pain,
        type: 'pain',
        startsOn: each.from,
        endsOn: each.until,
        restriction: each.restriction,
      })),
    ],
  }
}

/** Pain leaves a Goal Event in the plan, for the Athlete to confirm they still race; any other Interruption takes it out. */
export const racesThrough = (covering: readonly Interruption[]): boolean =>
  covering.every((each) => each.type === 'pain')

/** Asks the Athlete to confirm a Goal Event inside a Pain Report's Restriction, named by the report and its day. */
export const confirmRace = (each: Interruption): Reason =>
  reason('confirm-race', { pain: each.id, reportedOn: each.startsOn })

/** What a reason names an Interruption by: a Pain Report's limit by its report, so the app never looks for time off the Athlete never added. */
export const limitOf = (each: Interruption): Record<string, string> =>
  each.type === 'pain' ? { pain: each.id } : { interruption: each.id }

/** One change of the plan easing pain: the Workout as it is, and as it will be, null for one taken out. */
export interface PainChange {
  readonly before: Workout
  readonly after: Workout | null
}

export interface EasedPain {
  readonly easing: PainEasing
  readonly changes: readonly PainChange[]
  /** Why the Proposal is made, for the Athlete: the pain, what it carries on and whether to see a professional. */
  readonly reasons: readonly Reason[]
}

const covers = (each: Interruption, n: number) =>
  dayNumber(each.startsOn) <= n &&
  (each.endsOn === null || n <= dayNumber(each.endsOn))

const stopsTraining = (each: Interruption) =>
  each.endsOn === null ||
  each.restriction === null ||
  each.restriction === 'no-training'

export const DAY_CODES: ReadonlySet<string> = new Set([
  'purpose',
  'preferred-day',
  'double-day',
])

/** An easy session of `sport` in place of `from`, on its day and as long as `minutes`, saying `why`. */
export const easyOf = (
  input: PlanInput,
  from: Workout,
  sport: EnduranceSport,
  minutes: number,
  why: readonly Reason[]
): EnduranceWorkout => {
  const targets = targetsFor(
    sport,
    'endurance',
    input.thresholds.find((each) => each.sport === sport)
  )
  return {
    kind: 'easy',
    date: from.date,
    sport,
    template: sport === 'running' ? 'easy-run' : 'endurance-ride',
    minutes,
    trainingLoad: Math.round(loadOf(minutes, BANDS.endurance.factor)),
    warmUp: null,
    main: { kind: 'steady', minutes, intensity: 'endurance', targets },
    coolDown: null,
    reasons: [
      // What it trains and why on its day stay as they were.
      ...from.reasons.filter(({ code }) => DAY_CODES.has(code)),
      reason('easy-session'),
      ...why,
      reason(
        'intensity',
        targets.zone === null
          ? { intensity: 'endurance' }
          : {
              intensity: 'endurance',
              zone: targets.zone.number,
              by: targets.zone.kind,
            }
      ),
    ],
  }
}

/**
 * The changes that keep the plan within a Pain Report's Restriction and the
 * easy days after it, from `today` while nothing today is done, and from the
 * day after once something is: each Workout a day no longer allows made easy
 * and short enough, as a ride where running is out, or taken out where
 * nothing fits, one a day. Today's Workout is only ever eased in place, as
 * `keepsTodayNoHarder` allows, or taken out. Null for a report the input
 * does not hold.
 */
export const easePain = (
  input: PlanInput,
  plan: SeasonPlan,
  pain: string,
  today: { readonly date: Day; readonly begun: boolean }
): EasedPain | null => {
  const easing = painEasings(input.painReports ?? []).find(
    (each) => each.pain === pain
  )
  if (easing === undefined) return null
  const limits = withPain(input).interruptions
  const own = limits.find((each) => each.type === 'pain' && each.id === pain)
  if (own === undefined) return null
  const start = dayNumber(easing.from)
  const end = dayNumber(easing.until)
  const restart = restartDays(own, end - start + 1)
  const todayNumber = dayNumber(today.date)
  const first = Math.max(start, todayNumber + (today.begun ? 1 : 0))
  const kept = new Set<number>()
  const changes: PainChange[] = []
  const workouts = plan.phases.flatMap((phase) =>
    phase.weeks.flatMap((week) => week.workouts)
  )
  for (const workout of workouts) {
    const n = dayNumber(workout.date)
    if (n < first || n > end + restart) continue
    const after = eased(input, workout, n, limits, kept, {
      pain,
      days: restart,
      restarting: n > end,
      medical: isMedical(own),
    })
    // A session the Athlete may be about to start is never swapped for another, and today's race always stays.
    const fit =
      n !== todayNumber || after === workout
        ? after
        : workout.kind === 'goal-event'
          ? (after ?? workout)
          : after !== null && !noHeavier(workout, after)
            ? null
            : after
    if (fit !== null) kept.add(n)
    if (fit !== workout) changes.push({ before: workout, after: fit })
  }
  return {
    easing,
    changes,
    reasons: reasonsOf(input, easing),
  }
}

// Each strength Template with a jump, and the one of the same length without.
const WITHOUT_JUMP: Readonly<Partial<Record<TemplateName, TemplateName>>> = {
  'strength-power': 'strength-endurance',
  'bodyweight-power': 'bodyweight-strength',
  'bodyweight-full-body-power': 'bodyweight-full-body',
}

const eased = (
  input: PlanInput,
  workout: Workout,
  n: number,
  limits: readonly Interruption[],
  kept: ReadonlySet<number>,
  own: { pain: string; days: number; restarting: boolean; medical: boolean }
): Workout | null => {
  const covering = limits.filter((each) => covers(each, n))
  if (covering.length === 0) {
    // After pain that stopped training, the easy days keep long sessions and strength out too, as after an injury.
    if (!own.restarting || workout.kind === 'goal-event') return workout
    if (workout.kind === 'strength') {
      if (own.medical) return null
      // What just hurt does not jump yet.
      const still = WITHOUT_JUMP[workout.template]
      return still !== undefined
        ? asTemplate(
            input,
            workout,
            still,
            reason('easy-restart', { pain: own.pain, days: own.days })
          )
        : workout
    }
    if (workout.kind === 'mobility') return workout
    if (workout.kind !== 'hard' && !(own.medical && workout.kind === 'long'))
      return workout
    const why = reason('easy-restart', { pain: own.pain, days: own.days })
    const minutes = Math.min(workout.minutes, EASY_MOST_MINUTES[workout.sport])
    return easyOf(input, workout, workout.sport, minutes, [why])
  }
  // The race stays for the Athlete to confirm; only the training around it eases.
  if (workout.kind === 'goal-event') {
    if (!racesThrough(covering)) return null
    const asks = covering
      .map(confirmRace)
      .filter(
        (asked) =>
          !workout.reasons.some(
            (each) =>
              each.code === asked.code && each.params.pain === asked.params.pain
          )
      )
    return asks.length === 0
      ? workout
      : { ...workout, reasons: [...workout.reasons, ...asks] }
  }
  const short = covering.some((each) => each.restriction !== 'easy-only')
  // An easy-only Restriction keeps mobility, as planning does.
  if (workout.kind === 'mobility')
    return covering.some(stopsTraining) || short ? null : workout
  // A Restriction keeps a day to one session.
  if (
    covering.some(stopsTraining) ||
    workout.kind === 'strength' ||
    kept.has(n)
  )
    return null
  const sport: EnduranceSport = short ? 'cycling' : workout.sport
  const most = short ? RESTRICTED_MOST_MINUTES : EASY_MOST_MINUTES[sport]
  if (
    workout.kind === 'easy' &&
    workout.sport === sport &&
    workout.minutes <= most
  )
    return workout
  const why = covering.map((each) =>
    reason('restriction', {
      ...limitOf(each),
      restriction: each.restriction ?? 'no-training',
    })
  )
  return easyOf(input, workout, sport, Math.min(workout.minutes, most), why)
}

const reasonsOf = (input: PlanInput, easing: PainEasing): Reason[] => {
  const report = (input.painReports ?? []).find(
    (each) => each.id === easing.pain
  )
  return [
    reason('pain-eased', {
      pain: easing.pain,
      area: report?.area ?? '',
      severity: report?.severity ?? '',
      movement: report?.changesMovement === true ? 'changed' : 'unchanged',
      restriction: easing.restriction,
      from: easing.from,
      until: easing.until,
    }),
    ...(easing.lengthens === null
      ? []
      : [reason('pain-lengthened', { pain: easing.lengthens })]),
    ...(easing.seeAProfessional ? [reason('see-a-professional')] : []),
  ]
}
