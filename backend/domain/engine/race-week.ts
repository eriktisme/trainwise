import { covers } from './calendar'
import { byText, type Day, dayNumber, mondayOf } from './days'
import type {
  EnduranceSport,
  GoalEvent,
  PlanInput,
  Priority,
  Restriction,
  SportThresholds,
  Target,
} from './inputs'
import { BANDS } from './intensity'
import { strictness, withPain } from './pain'
import type { Range, SeasonPlan, Workout, ZoneLabel } from './plan'
import { zoneAt } from './targets'

/*
 * Race Week: the pacing, the rest of the Taper and the fuelling for an A or B
 * Goal Event. Its numbers live here rather than in rules.ts, since no plan
 * uses them; the README gives the basis of each.
 */

/** Days before a Goal Event its Race Week starts; the day itself is in it too. */
export const RACE_WEEK_DAYS = 7

const RACE_WEEK_PRIORITIES: readonly Priority[] = ['A', 'B']

/** A run's splits, every this many metres, and the finish. */
const SPLIT_METERS = 5000

/** At most this many splits, so an ultra's are every 10 km or more rather than a list too long to send. */
const MOST_SPLITS = 40

/** A run built for finishing goes at the middle of the endurance band, the pace of the plan's easy and long runs. */
const FINISHING = BANDS.endurance

/** The most a ride's steady effort may be, in percent of threshold power, by how long it is likely to take: the low end of Coggan's race bands, and lower past them. */
const RIDE_CAPS: readonly {
  readonly upToMinutes: number | null
  readonly share: number
}[] = [
  { upToMinutes: 60, share: 95 },
  { upToMinutes: 120, share: 90 },
  { upToMinutes: 240, share: 85 },
  { upToMinutes: 360, share: 80 },
  { upToMinutes: null, share: 75 },
]

/** Points of threshold power below the cap in a ride's first hours, the first hour first, while the ride has hours after them. */
const HELD_BACK = [10, 5] as const

/** Speeds in metres per second to estimate how long it takes, only where neither a time Target nor a threshold pace says. */
const ESTIMATED_SPEED: Readonly<Record<EnduranceSport, number>> = {
  running: 2.5,
  cycling: 25 / 3.6,
}

/** Carbohydrate during, in grams an hour, by how many minutes the Goal Event is likely to take; none up to the first. Above 60 grams only up to what the gut has practised. */
const CARBOHYDRATE: readonly {
  readonly fromMinutes: number
  readonly grams: Range
  readonly practisedOnly: boolean
}[] = [
  { fromMinutes: 150, grams: { low: 60, high: 90 }, practisedOnly: true },
  { fromMinutes: 60, grams: { low: 30, high: 60 }, practisedOnly: false },
]

/** Taking carbohydrate every this many minutes, rather than all at once. */
const CARBOHYDRATE_EVERY_MINUTES = 20

/** Carbohydrate-rich meals for this many days before, from this many minutes of racing. */
const LOADING_DAYS = 2
const LOADING_FROM_MINUTES = 90

/** Drinking during, in millilitres an hour, to thirst, from this many minutes. */
const FLUID_MILLILITRES: Range = { low: 400, high: 800 }
const FLUID_FROM_MINUTES = 60

/** Electrolytes in what is drunk during, from this many minutes. */
const ELECTROLYTES_FROM_MINUTES = 120

/** The last meal this many hours before the start. */
const BREAKFAST_HOURS_BEFORE = 3

/** One elapsed time on the way, at this many metres. */
export interface Split {
  readonly meters: number
  readonly seconds: number
}

/** The most effort in a stretch of a ride's hours, in the Athlete's own numbers, each null when they have no Threshold for it. */
export interface HourCap {
  /** The stretch's first and last hour, counted from 1. */
  readonly fromHour: number
  readonly toHour: number
  readonly power: number | null
  readonly heartRate: number | null
  readonly zone: ZoneLabel | null
}

/** Whether a pacing plan is for a time Target or built for finishing. */
export type PacingBasis = 'target-time' | 'finishing'

export interface RunPacing {
  readonly sport: 'running'
  readonly target: 'minimum' | 'stretch'
  readonly by: PacingBasis
  /** Null when finishing without a threshold pace, by heart rate or feel alone. */
  readonly finishSeconds: number | null
  readonly secondsPerKm: number | null
  /** The heart rate to stay in when built for finishing; null for a time Target or without a threshold heart rate. */
  readonly heartRate: Range | null
  readonly zone: ZoneLabel | null
  /** The elapsed time at each 5 km and at the finish; empty without a pace. */
  readonly splits: readonly Split[]
}

export interface RidePacing {
  readonly sport: 'cycling'
  readonly target: 'minimum' | 'stretch'
  readonly by: PacingBasis
  /** The time Target, or when built for finishing an estimate from the distance. */
  readonly finishSeconds: number
  /** The held-back first hours, one each, then one cap for the rest. */
  readonly hours: readonly HourCap[]
  /** A stretch Target short enough to fall in a harder band than the minimum Target's, so its cap is higher. */
  readonly beyondMinimumBand: boolean
}

export type Pacing = RunPacing | RidePacing

export type FuellingCode =
  | 'carbohydrate-days-before'
  | 'meal-evening-before'
  | 'breakfast'
  | 'drink-before'
  | 'nothing-new'
  | 'carbohydrate-during'
  | 'drink-during'
  | 'electrolytes'
  | 'recover-after'

export type FuellingWhen =
  | 'days-before'
  | 'evening-before'
  | 'morning'
  | 'during'
  | 'after'

/** One step of the Fuelling Checklist, as a code and its numbers, so the app words it and the Athlete ticks it. */
export interface FuellingStep {
  readonly code: FuellingCode
  readonly when: FuellingWhen
  readonly params: Readonly<Record<string, number>>
}

/** A Pain Report's Restriction that covers the Goal Event's day, so the Athlete confirms they still race before pushing for a Target. */
export interface RaceToConfirm {
  readonly pain: string
  readonly reportedOn: Day
  readonly restriction: Restriction | null
}

/** What an A or B Goal Event's Race Week holds, from 7 days before it to the day itself. */
export interface RaceWeek {
  readonly goalEventId: string
  readonly date: Day
  readonly sport: EnduranceSport
  readonly priority: Priority
  readonly daysToGo: number
  /** How long the Goal Event is likely to take, which sets the fuelling. */
  readonly expectedMinutes: number
  /** One for the minimum Target, then one for the stretch Target when there is one and no pain covers the day. */
  readonly pacing: readonly Pacing[]
  /** The approved Season Plan's Workouts from today to the day before the Goal Event, with their reasons, and any other Goal Event in those days; never a Recovery phase's, but for a Goal Event raced inside one, the days of its own Week. */
  readonly taper: readonly Workout[]
  /** Set when a Pain Report's Restriction covers the day. */
  readonly confirm: RaceToConfirm | null
  readonly fuelling: readonly FuellingStep[]
}

const speedOfTime = (event: GoalEvent, seconds: number) =>
  event.distanceMeters / seconds

// From the finish time itself, so the last split is the finish whatever the rounding.
const splitsAt = (meters: number, finishSeconds: number): Split[] => {
  const every = SPLIT_METERS * Math.ceil(meters / SPLIT_METERS / MOST_SPLITS)
  return Array.from({ length: Math.ceil(meters / every) }, (_, i) => {
    const at = Math.min((i + 1) * every, meters)
    return { meters: at, seconds: Math.round((at / meters) * finishSeconds) }
  })
}

const runPacing = (
  event: GoalEvent,
  target: Target,
  which: RunPacing['target'],
  thresholds: SportThresholds | undefined
): RunPacing => {
  const thresholdPace = thresholds?.thresholdPace ?? null
  const speed =
    target.kind === 'time'
      ? speedOfTime(event, target.seconds)
      : thresholdPace === null
        ? null
        : (thresholdPace * (FINISHING.pace[0] + FINISHING.pace[1])) / 200
  const secondsPerKm = speed === null ? null : Math.round(1000 / speed)
  const heartRate =
    target.kind === 'finish' && thresholds?.thresholdHeartRate != null
      ? {
          low: Math.round(
            (thresholds.thresholdHeartRate * FINISHING.heartRate[0]) / 100
          ),
          high: Math.round(
            (thresholds.thresholdHeartRate * FINISHING.heartRate[1]) / 100
          ),
        }
      : null
  const zone =
    speed !== null && thresholdPace !== null && thresholds !== undefined
      ? zoneAt(thresholds.paceZones, (speed / thresholdPace) * 100, 'pace')
      : heartRate !== null && thresholds !== undefined
        ? zoneAt(
            thresholds.heartRateZones,
            (heartRate.low + heartRate.high) / 2,
            'heart-rate'
          )
        : null
  const finishSeconds =
    target.kind === 'time'
      ? target.seconds
      : speed === null
        ? null
        : Math.round(event.distanceMeters / speed)
  return {
    sport: 'running',
    target: which,
    by: target.kind === 'time' ? 'target-time' : 'finishing',
    finishSeconds,
    secondsPerKm,
    heartRate,
    zone,
    splits:
      finishSeconds === null
        ? []
        : splitsAt(event.distanceMeters, finishSeconds),
  }
}

// Heart rate in step with power, by where a share of threshold power sits in its band's power range.
const heartRateShareAt = (powerShare: number): number => {
  const band =
    Object.values(BANDS).find(({ power }) => powerShare <= power[1]) ??
    BANDS.vo2max
  const [low, high] = band.power
  const along = Math.min(1, Math.max(0, (powerShare - low) / (high - low)))
  return band.heartRate[0] + along * (band.heartRate[1] - band.heartRate[0])
}

const capFor = (minutes: number): number =>
  (
    RIDE_CAPS.find(
      ({ upToMinutes }) => upToMinutes === null || minutes <= upToMinutes
    ) ?? { share: 65 }
  ).share

const finishSecondsOfRide = (event: GoalEvent, target: Target) =>
  target.kind === 'time'
    ? target.seconds
    : Math.round(event.distanceMeters / ESTIMATED_SPEED.cycling)

const capAt = (share: number, thresholds: SportThresholds | undefined) => {
  const power =
    thresholds?.thresholdPower == null
      ? null
      : Math.round((thresholds.thresholdPower * share) / 100)
  const heartRate =
    thresholds?.thresholdHeartRate == null
      ? null
      : Math.round(
          (thresholds.thresholdHeartRate * heartRateShareAt(share)) / 100
        )
  const zone =
    thresholds === undefined
      ? null
      : power !== null
        ? zoneAt(thresholds.powerZones, share, 'power')
        : heartRate !== null
          ? zoneAt(thresholds.heartRateZones, heartRate, 'heart-rate')
          : null
  return { power, heartRate, zone }
}

const ridePacing = (
  event: GoalEvent,
  target: Target,
  which: RidePacing['target'],
  thresholds: SportThresholds | undefined
): RidePacing => {
  const finishSeconds = finishSecondsOfRide(event, target)
  const cap = capFor(finishSeconds / 60)
  const hourCount = Math.max(1, Math.ceil(finishSeconds / 3600))
  const heldBack = HELD_BACK.slice(0, hourCount - 1)
  const hours: HourCap[] = [
    ...heldBack.map((points, i) => ({
      fromHour: i + 1,
      toHour: i + 1,
      ...capAt(cap - points, thresholds),
    })),
    {
      fromHour: heldBack.length + 1,
      toHour: hourCount,
      ...capAt(cap, thresholds),
    },
  ]
  return {
    sport: 'cycling',
    target: which,
    by: target.kind === 'time' ? 'target-time' : 'finishing',
    finishSeconds,
    hours,
    beyondMinimumBand:
      which === 'stretch' &&
      cap > capFor(finishSecondsOfRide(event, event.minimumTarget) / 60),
  }
}

const pacingOf = (
  event: GoalEvent,
  thresholds: SportThresholds | undefined,
  withStretch: boolean
): Pacing[] => {
  const targets: [Target, Pacing['target']][] = [
    [event.minimumTarget, 'minimum'],
    ...(event.stretchTarget === null || !withStretch
      ? []
      : [[event.stretchTarget, 'stretch'] as [Target, Pacing['target']]]),
  ]
  return targets.map(([target, which]) =>
    event.sport === 'running'
      ? runPacing(event, target, which, thresholds)
      : ridePacing(event, target, which, thresholds)
  )
}

// The minimum Target's time, or else an estimate from the distance.
const expectedMinutesOf = (event: GoalEvent, pacing: readonly Pacing[]) => {
  const seconds =
    pacing[0]?.finishSeconds ??
    event.distanceMeters / ESTIMATED_SPEED[event.sport]
  return Math.round(seconds / 60)
}

const fuellingFor = (minutes: number): FuellingStep[] => {
  const step = (
    code: FuellingCode,
    when: FuellingWhen,
    params: Record<string, number> = {}
  ): FuellingStep => ({ code, when, params })
  const carbohydrate = CARBOHYDRATE.find(
    ({ fromMinutes }) => minutes > fromMinutes
  )
  return [
    ...(minutes > LOADING_FROM_MINUTES
      ? [
          step('carbohydrate-days-before', 'days-before', {
            days: LOADING_DAYS,
          }),
        ]
      : []),
    step('meal-evening-before', 'evening-before'),
    step('breakfast', 'morning', { hoursBefore: BREAKFAST_HOURS_BEFORE }),
    step('drink-before', 'morning'),
    step('nothing-new', 'morning'),
    ...(carbohydrate === undefined
      ? []
      : [
          step('carbohydrate-during', 'during', {
            gramsLow: carbohydrate.grams.low,
            gramsHigh: carbohydrate.grams.high,
            everyMinutes: CARBOHYDRATE_EVERY_MINUTES,
            ...(carbohydrate.practisedOnly ? { practisedOnly: 1 } : {}),
          }),
        ]),
    ...(minutes > FLUID_FROM_MINUTES
      ? [
          step('drink-during', 'during', {
            millilitresLow: FLUID_MILLILITRES.low,
            millilitresHigh: FLUID_MILLILITRES.high,
            toThirst: 1,
          }),
        ]
      : []),
    ...(minutes > ELECTROLYTES_FROM_MINUTES
      ? [step('electrolytes', 'during')]
      : []),
    step('recover-after', 'after'),
  ]
}

/**
 * The Race Week of each A or B Goal Event that the approved Season Plan
 * holds on its day, from 7 days before it to the day itself: how to pace it
 * for each Target, the rest of its Taper and a Fuelling Checklist. It needs
 * no Forecast, and reads only the plan, the Goal Events, the Thresholds and
 * what limits the day. Any Interruption but pain on the day means none, and
 * pain asks the Athlete to confirm they race, with no stretch pacing.
 */
export const raceWeeks = (
  input: PlanInput,
  plan: SeasonPlan,
  today: Day
): RaceWeek[] => {
  const phases = plan.phases.flatMap((phase) =>
    phase.weeks.flatMap((week) =>
      week.workouts.map((workout) => ({ workout, phase: phase.kind }))
    )
  )
  // A Goal Event moved since the plan was approved has no Race Week until its new plan is.
  const plannedOn = new Map(
    phases.flatMap(({ workout }) =>
      workout.kind === 'goal-event'
        ? [[workout.goalEventId, workout.date] as const]
        : []
    )
  )
  // A Goal Event raced inside an earlier one's recovery has no taper of its own, so the days of its own Week lead into it.
  const leadsIn = (event: GoalEvent, day: Day): boolean =>
    dayNumber(day) >= mondayOf(dayNumber(event.date)) &&
    phases.some(
      ({ workout, phase }) =>
        workout.kind === 'goal-event' &&
        workout.goalEventId === event.id &&
        phase === 'recovery'
    )
  const { interruptions } = withPain(input)
  const now = dayNumber(today)
  return input.goalEvents
    .filter(
      (event) =>
        RACE_WEEK_PRIORITIES.includes(event.priority) &&
        plannedOn.get(event.id) === event.date &&
        dayNumber(event.date) >= now &&
        dayNumber(event.date) - now <= RACE_WEEK_DAYS
    )
    .toSorted((a, b) => byText(a.date, b.date) || byText(a.id, b.id))
    .flatMap((event) => {
      const covering = interruptions.filter((each) =>
        covers(each, dayNumber(event.date))
      )
      if (covering.some(({ type }) => type !== 'pain')) return []
      // The strictest pain asks, and the newest of equals, so a worse report asks again.
      const [pain] = covering.toSorted(
        (a, b) =>
          strictness(b.restriction ?? 'easy-only') -
            strictness(a.restriction ?? 'easy-only') ||
          byText(b.startsOn, a.startsOn) ||
          byText(b.id, a.id)
      )
      const confirm =
        pain === undefined
          ? null
          : {
              pain: pain.id,
              reportedOn: pain.startsOn,
              restriction: pain.restriction,
            }
      const pacing = pacingOf(
        event,
        input.thresholds.find(({ sport }) => sport === event.sport),
        confirm === null
      )
      const expectedMinutes = expectedMinutesOf(event, pacing)
      return [
        {
          goalEventId: event.id,
          date: event.date,
          sport: event.sport,
          priority: event.priority,
          daysToGo: dayNumber(event.date) - now,
          expectedMinutes,
          pacing,
          taper: phases
            .filter(
              ({ workout, phase }) =>
                (phase !== 'recovery' || leadsIn(event, workout.date)) &&
                workout.date >= today &&
                workout.date < event.date
            )
            .map(({ workout }) => workout),
          fuelling: fuellingFor(expectedMinutes),
          confirm,
        },
      ]
    })
}
