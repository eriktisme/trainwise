import { dayNumber, dayOf } from './days'
import type {
  GoalEvent,
  Interruption,
  PlanInput,
  ReadinessInput,
  RecentActivity,
  SportThresholds,
  WellnessMeasure,
  WellnessReading,
} from './inputs'
import type { SeasonPlan, Week, Workout } from './plan'

/* Small inputs and readers for the engine's specs. */

export const STARTS_ON = '2027-01-04'

export const goalEvent = (overrides: Partial<GoalEvent> = {}): GoalEvent => ({
  id: 'half',
  name: 'Half marathon',
  date: '2027-05-02',
  sport: 'running',
  distanceMeters: 21_097,
  priority: 'A',
  minimumTarget: { kind: 'finish' },
  stretchTarget: null,
  ...overrides,
})

export const interruption = (
  overrides: Partial<Interruption> = {}
): Interruption => ({
  id: 'time-off',
  type: 'holiday',
  startsOn: '2027-02-08',
  endsOn: '2027-02-14',
  restriction: null,
  ...overrides,
})

export const THRESHOLDS: readonly SportThresholds[] = [
  {
    sport: 'running',
    thresholdPace: 4,
    thresholdPower: null,
    thresholdHeartRate: 170,
    paceZones: [77.5, 87.7, 94.3, 100, 103.4, 111.5, null].map((upTo) => ({
      name: null,
      upTo,
    })),
    powerZones: [],
    heartRateZones: [],
  },
  {
    sport: 'cycling',
    thresholdPace: null,
    thresholdPower: 250,
    thresholdHeartRate: 165,
    paceZones: [],
    powerZones: [55, 75, 90, 105, 120, 150, null].map((upTo, i) => ({
      name: i === 1 ? 'Endurance' : null,
      upTo,
    })),
    heartRateZones: [],
  },
]

/** Four weeks of steady training before the plan, this much Training Load a week, split evenly over the Sports. */
export const history = (
  weeklyLoad: number,
  sports: readonly RecentActivity['sport'][] = ['running', 'cycling'],
  startsOn = STARTS_ON
): RecentActivity[] =>
  Array.from({ length: 28 }, (_, i) => i)
    .filter((i) => i % 7 < sports.length)
    .map((i) => ({
      on: dayOf(dayNumber(startsOn) - 28 + i),
      sport: sports[i % 7] ?? 'running',
      trainingLoad: weeklyLoad / sports.length,
    }))

export const input = (overrides: Partial<PlanInput> = {}): PlanInput => ({
  startsOn: STARTS_ON,
  goalEvents: [goalEvent()],
  availability: {
    hoursPerWeek: 6,
    preferredDays: [
      { day: 'tuesday', times: ['morning'] },
      { day: 'wednesday', times: ['evening'] },
      { day: 'thursday', times: ['morning'] },
      { day: 'saturday', times: ['morning'] },
      { day: 'sunday', times: ['morning'] },
    ],
    doubleDays: [],
    gymAccess: false,
  },
  interruptions: [],
  thresholds: THRESHOLDS,
  recentActivities: history(300),
  ...overrides,
})

export const weeksOf = (plan: SeasonPlan): Week[] =>
  plan.phases.flatMap((phase) => phase.weeks)

export const workoutsOf = (plan: SeasonPlan): Workout[] =>
  weeksOf(plan).flatMap((week) => week.workouts)

export const trainingOf = (plan: SeasonPlan) =>
  workoutsOf(plan).filter((workout) => workout.kind !== 'goal-event')

export const codesOf = (reasons: readonly { code: string }[]): string[] =>
  reasons.map((each) => each.code)

export const READINESS_DAY = '2027-03-01'
/** The day this many days before `READINESS_DAY`. */
export const readinessDayBefore = (days: number) =>
  dayOf(dayNumber(READINESS_DAY) - days)
const before = readinessDayBefore

// Sleep about 7 hours, a resting heart rate about 50 and HRV about 65, each varying a little from day to day.
const USUAL: Readonly<Record<WellnessMeasure, [number, number]>> = {
  'sleep duration': [7 * 3600, 1800],
  'resting heart rate': [50, 2],
  'hrv rmssd': [65, 5],
  'hrv sdnn': [80, 6],
}
const WAVE = [-1, -0.5, 0, 0.5, 1]

export const wellnessReading = (
  back: number,
  measure: WellnessMeasure,
  value: number,
  provider = 'intervals.icu'
): WellnessReading => ({
  day: before(back),
  measure,
  value,
  provider,
  plausible: true,
})

const wellnessHistory = (
  measure: WellnessMeasure,
  days = 42,
  provider?: string
): WellnessReading[] =>
  Array.from({ length: days }, (_, i) =>
    wellnessReading(
      i + 1,
      measure,
      USUAL[measure][0] + USUAL[measure][1] * (WAVE[i % WAVE.length] ?? 0),
      provider
    )
  )

const MEASURED: readonly WellnessMeasure[] = [
  'sleep duration',
  'resting heart rate',
  'hrv rmssd',
]

/** For Readiness: an Athlete with six weeks of usual days and Form; `today` sets this morning's values, the usual middle otherwise. */
export const readinessOf = ({
  today = {},
  measures = MEASURED,
  days = 42,
  formToday = 0,
}: {
  today?: Partial<Record<WellnessMeasure, number | null>>
  measures?: readonly WellnessMeasure[]
  days?: number
  formToday?: number
} = {}): ReadinessInput => ({
  today: READINESS_DAY,
  wellness: measures.flatMap((measure) => {
    const value =
      today[measure] === undefined ? USUAL[measure][0] : today[measure]
    return [
      ...wellnessHistory(measure, days),
      ...(value === null ? [] : [wellnessReading(0, measure, value)]),
    ]
  }),
  form: [
    { day: before(1), form: formToday },
    ...Array.from({ length: 42 }, (_, i) => ({
      day: before(i + 2),
      form: 5 * (WAVE[i % WAVE.length] ?? 0),
    })),
  ],
})
