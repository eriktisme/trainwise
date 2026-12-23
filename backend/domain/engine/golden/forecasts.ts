import {
  addDays,
  type Availability,
  type ForecastActivity,
  type ForecastInput,
  type ForecastReason,
  forecastGoalEvent,
  type GoalEvent,
  type LimiterJudgement,
  type PlanInput,
  planSeason,
  type ResultRange,
  type SportThresholds,
} from '@/domain/engine'

import frozen from './inputs/forecasts.json'

/*
 * Each Synthetic Athlete's season as the engine sees it, frozen as data by
 * freeze-forecasts.ts: 60 weeks of Activities up to their first Goal Event,
 * so Fitness has its 252 days before the first day forecast, their
 * Thresholds as set 24 weeks before it, and the Goal Events and Availability
 * of their roster entry, with their weight. All of it is made up. `rising`
 * gets 8% faster and stronger over the season, so its Forecast should
 * improve, and time-crunched's sportive has its course.
 */
interface Season {
  readonly seasonStartsOn: string
  readonly thresholdsSetOn: string
  readonly goalEvents: readonly GoalEvent[]
  readonly availability: Availability
  readonly planFollowed: { readonly due: number; readonly done: number }
  readonly weightKilograms: number
  readonly thresholds: readonly (SportThresholds & { readonly setOn: string })[]
  readonly activities: readonly ForecastActivity[]
}

export const SEASONS = frozen as unknown as Readonly<Record<string, Season>>

const daysAfter = (day: string, days: number): string => addDays(day, days)

/** Every fourth Monday of the 24 weeks before the first Goal Event, and three days before it, in its race week. */
const checkpointsOf = (season: Season): string[] => [
  ...[4, 8, 12, 16, 20].map((weeks) =>
    daysAfter(season.thresholdsSetOn, weeks * 7)
  ),
  daysAfter(season.goalEvents[0]?.date ?? season.seasonStartsOn, -3),
]

// Beyond what the models reach, so the golden file shows a Forecast with no range.
const BEYOND: readonly GoalEvent[] = [
  {
    id: '0193a5d0-0000-7000-8000-000000000901',
    name: '100 km trail run',
    date: '2027-08-15',
    sport: 'running',
    distanceMeters: 100_000,
    priority: 'C',
    minimumTarget: { kind: 'finish' },
    stretchTarget: null,
  },
  {
    id: '0193a5d0-0000-7000-8000-000000000902',
    name: '300 km brevet',
    date: '2027-08-15',
    sport: 'cycling',
    distanceMeters: 300_000,
    priority: 'C',
    minimumTarget: { kind: 'finish' },
    stretchTarget: null,
  },
]

/** The training of the 35 days before a day, as the planning context passes it to the engine. */
export const recentOf = (
  activities: readonly ForecastActivity[],
  today: string
): Pick<PlanInput, 'recentActivities' | 'recentRuns'> => {
  const recent = activities.filter(
    ({ on }) => on >= addDays(today, -35) && on < today
  )
  return {
    recentActivities: recent.map(({ on, sport, trainingLoad }) => ({
      on,
      sport,
      trainingLoad,
    })),
    recentRuns: recent
      .filter(({ sport, race }) => sport === 'running' && race !== true)
      .map(({ on, durationSeconds }) => ({
        on,
        minutes: Math.round(durationSeconds / 60),
      })),
  }
}

const inputOn = (
  season: Season,
  today: string,
  extra: readonly GoalEvent[] = []
): ForecastInput[] => {
  const activities = season.activities.filter(({ on }) => on <= today)
  const plan = planSeason({
    startsOn: today,
    goalEvents: season.goalEvents,
    availability: season.availability,
    interruptions: [],
    thresholds: season.thresholds,
    ...recentOf(activities, today),
  })
  return [...season.goalEvents, ...extra]
    .filter(({ date }) => date >= today)
    .map((goalEvent) => ({
      today,
      goalEvent,
      thresholds: season.thresholds,
      activities,
      plan,
      planFollowed: season.planFollowed,
      weightKilograms: season.weightKilograms,
    }))
}

// How much faster than their training says the time-crunched Athlete races.
const RACES_FASTER = 0.04

/*
 * The time-crunched Athlete on the day of their last checkpoint, after
 * racing a hilly 60 km ride two weeks before it 4% faster than their
 * training said, so their sportive's Forecast moves against the same day
 * without the race.
 */
const afterARace = (season: Season): ForecastInput[] => {
  const today = checkpointsOf(season).at(-1) ?? season.thresholdsSetOn
  const raceDay = daysAfter(today, -14)
  const course = { distanceMeters: 60_000, climbingMeters: 600 }
  const expected = forecastGoalEvent({
    today: raceDay,
    goalEvent: {
      id: '0193a5d0-0000-7000-8000-000000000903',
      name: 'Hilly 60 km',
      date: raceDay,
      sport: 'cycling',
      ...course,
      priority: 'C',
      minimumTarget: { kind: 'finish' },
      stretchTarget: null,
    },
    thresholds: season.thresholds,
    activities: season.activities.filter(({ on }) => on < raceDay),
    plan: null,
    planFollowed: null,
    weightKilograms: season.weightKilograms,
  })
  if (expected.kind === 'none') return []
  const seconds = Math.round(expected.today.likelySeconds * (1 - RACES_FASTER))
  const race: ForecastActivity = {
    on: raceDay,
    sport: 'cycling',
    durationSeconds: seconds,
    distanceMeters: course.distanceMeters,
    elevationGainMeters: course.climbingMeters,
    // About what an hour this hard loads.
    trainingLoad: Math.round((seconds / 3600) * 80),
    best20MinutePower: null,
    paceByHeartRate: null,
    race: true,
  }
  return inputOn(
    {
      ...season,
      activities: [...season.activities, race].toSorted((a, b) =>
        a.on < b.on ? -1 : a.on > b.on ? 1 : 0
      ),
    },
    today
  ).filter(({ goalEvent }) => goalEvent.sport === 'cycling')
}

const clock = (seconds: number): string => {
  const h = Math.floor(seconds / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  const s = seconds % 60
  const mm = String(m).padStart(2, '0')
  const ss = String(s).padStart(2, '0')
  return h > 0 ? `${h}:${mm}:${ss}` : `${m}:${ss}`
}

const range = ({
  fastestSeconds,
  likelySeconds,
  slowestSeconds,
}: ResultRange) =>
  `${clock(likelySeconds)} (${clock(fastestSeconds)} to ${clock(slowestSeconds)})`

const reasons = (label: string, list: readonly ForecastReason[]): string[] =>
  list.length === 0
    ? []
    : [
        `    ${label}: ${list
          .map(({ code, params }) =>
            [
              code,
              ...Object.entries(params).map(
                ([key, value]) => `${key}=${value}`
              ),
            ].join(' ')
          )
          .join(', ')}`,
      ]

const params = (each: {
  readonly params: Readonly<Record<string, string | number>>
}) =>
  Object.entries(each.params)
    .map(([key, value]) => `${key}=${value}`)
    .join(' ')

const judgementLine = (judgement: LimiterJudgement | undefined): string[] => {
  if (judgement === undefined) return []
  if (judgement.kind === 'waiting') return [`    waiting: ${params(judgement)}`]
  const { strongPoint, limiter, help } = judgement
  return [
    `    strong point: ${strongPoint === null ? 'none' : `${strongPoint.code} ${params(strongPoint)}`}`,
    `    limiter: ${limiter === null ? 'none' : `${limiter.code} ${params(limiter)}`}${help === null ? '' : `, help ${help.code} ${params(help)}`}`,
  ]
}

/** A Goal Event's Strong Point and Limiter as the golden file writes them, after the Forecast's head. */
const renderJudgement = (input: ForecastInput): string[] => {
  const forecast = forecastGoalEvent(input)
  return [
    `  ${input.today}, ${input.goalEvent.name}`,
    ...judgementLine(forecast.judgement),
  ]
}

const weeksBefore = (today: string, count: number) =>
  Array.from({ length: count }, (_, i) => ({
    weekOf: daysAfter(today, -7 * (count - i)),
    kept: true,
  }))

/*
 * Each Synthetic Athlete at its last checkpoint, three Weeks of its plan
 * kept, with every session's heart rate drifting 3%, then 8%, over its
 * second half, then with a single Week behind it and no heart rate, so a
 * reviewer sees each Strong Point and Limiter, and what judging waits for.
 */
const judgedSeasons = (season: Season): string[] => {
  const today = checkpointsOf(season).at(-2) ?? season.thresholdsSetOn
  const inputs = inputOn(season, today)
  return [0.03, 0.08]
    .flatMap((drift) => [
      `  heart rate drifting ${Math.round(drift * 100)}%`,
      ...inputs.flatMap((input) =>
        renderJudgement({
          ...input,
          judgedWeeks: weeksBefore(today, 3),
          activities: input.activities.map((activity) => ({
            ...activity,
            heartRateDrift: drift,
          })),
        })
      ),
    ])
    .concat([
      '  one Week in, no heart rate',
      ...inputs.flatMap((input) =>
        renderJudgement({ ...input, judgedWeeks: weeksBefore(today, 1) })
      ),
    ])
}

/** One Forecast as the golden file writes it: the head, the ranges, the Targets and its reasons. */
export const render = (input: ForecastInput): string[] => {
  const forecast = forecastGoalEvent(input)
  const head = `  ${input.today}, ${input.goalEvent.name}: ${forecast.kind === 'none' ? 'no range, ' : ''}${forecast.confidence}`
  if (forecast.kind === 'none')
    return [
      head,
      ...reasons('gaps', forecast.gaps),
      ...reasons('improve', forecast.improvements),
    ]
  return [
    head,
    `    today ${range(forecast.today)}, on the day ${range(forecast.onTheDay)}`,
    `    targets: ${forecast.targets
      .map(
        ({ which, target, outlook }) =>
          `${which} ${target.kind === 'time' ? clock(target.seconds) : 'finish'} ${outlook}`
      )
      .join(', ')}`,
    ...reasons('rests on', forecast.factors),
    ...reasons('gaps', forecast.gaps),
    ...reasons('improve', forecast.improvements),
  ]
}

/** Every Forecast input the golden file holds, beyond the models' included, for specs that read the Forecasts themselves. */
export const goldenForecastInputs = (): ForecastInput[] =>
  Object.values(SEASONS).flatMap((season) => [
    ...checkpointsOf(season).flatMap((today) => inputOn(season, today)),
    ...inputOn(
      { ...season, goalEvents: [] },
      checkpointsOf(season).at(-1) ?? season.thresholdsSetOn,
      BEYOND
    ),
    ...afterARace(season),
  ])

/**
 * Each Synthetic Athlete's Forecasts across their season, as text, for the
 * golden file. A reviewer should see `rising` get faster; a Goal Event far off
 * wider and less sure than one close by; time-crunched wider, since it follows
 * its plan loosely, and `medium` where it can be, since its sportive has a
 * course; the two-event sportive, which has none, stay `low`; and
 * time-crunched's sportive about 4% faster and narrower after the race.
 */
export const renderForecasts = (): string => {
  const seasons = Object.entries(SEASONS).map(([key, season]) =>
    [
      key,
      ...checkpointsOf(season).flatMap((today) =>
        inputOn(season, today).flatMap(render)
      ),
    ].join('\n')
  )
  const twoEvent = SEASONS['two-event']
  const beyond =
    twoEvent === undefined
      ? []
      : [
          [
            'beyond the models, for the two-event Athlete',
            ...inputOn(
              { ...twoEvent, goalEvents: [] },
              checkpointsOf(twoEvent).at(-1) ?? twoEvent.thresholdsSetOn,
              BEYOND
            ).flatMap(render),
          ].join('\n'),
        ]
  const timeCrunched = SEASONS['time-crunched']
  const raced =
    timeCrunched === undefined
      ? []
      : [
          [
            'after a race 4% faster than training, for the time-crunched Athlete',
            ...afterARace(timeCrunched).flatMap(render),
          ].join('\n'),
        ]
  const judged = Object.entries(SEASONS).map(([key, season]) =>
    [`what to work on, for ${key}`, ...judgedSeasons(season)].join('\n')
  )
  return [...seasons, ...beyond, ...raced, ...judged].join('\n\n') + '\n'
}
