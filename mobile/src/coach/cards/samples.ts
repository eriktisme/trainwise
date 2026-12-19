import type {
  ForecastCard,
  ReadinessCard,
  WeekCard,
  WorkoutCard,
} from '@repo/contracts'

/** The phone's day the sample cards are drawn on, a Saturday. */
export const SAMPLE_TODAY = '2026-12-19'

const workout = (
  id: string,
  date: string,
  sport: WeekCard['workouts'][number]['sport'],
  kind: string,
  template: string,
  minutes: number,
  status: string
) => ({
  id: `0193f0a0-0000-7000-8000-00000000000${id}`,
  date,
  sport,
  kind,
  template,
  minutes,
  status,
})

/** A Week part-way through: an extra run, a tempo cut short, a missed strength session, a ride done, and today's long run to come. */
export const SAMPLE_WEEK_CARD: WeekCard = {
  kind: 'week',
  startsOn: '2026-12-14',
  endsOn: '2026-12-20',
  covers: { from: '2026-12-14', until: '2026-12-20' },
  phase: { kind: 'base', week: 1, of: 4 },
  planned: { minutes: 335, trainingLoad: 287 },
  done: { seconds: 179 * 60, trainingLoad: 166 },
  workouts: [
    workout('1', '2026-12-15', 'running', 'hard', 'tempo-run', 45, 'done'),
    workout(
      '2',
      '2026-12-16',
      'strength',
      'strength',
      'strength-endurance',
      40,
      'missed'
    ),
    workout('3', '2026-12-17', 'cycling', 'easy', 'endurance-ride', 90, 'done'),
    workout('4', '2026-12-19', 'running', 'long', 'long-run', 100, 'planned'),
    workout(
      '5',
      '2026-12-20',
      'cycling',
      'easy',
      'endurance-ride',
      60,
      'planned'
    ),
  ],
  activities: [
    {
      id: '0193f0a0-0000-7000-8000-0000000000a1',
      date: '2026-12-14',
      sport: 'running',
      seconds: 59 * 60,
      distanceMeters: 10_000,
      workoutId: null,
      asWritten: true,
    },
    {
      id: '0193f0a0-0000-7000-8000-0000000000a2',
      date: '2026-12-15',
      sport: 'running',
      seconds: 40 * 60,
      distanceMeters: 7800,
      workoutId: '0193f0a0-0000-7000-8000-000000000001',
      asWritten: false,
    },
    {
      id: '0193f0a0-0000-7000-8000-0000000000a3',
      date: '2026-12-17',
      sport: 'cycling',
      seconds: 80 * 60,
      distanceMeters: 38_000,
      workoutId: '0193f0a0-0000-7000-8000-000000000003',
      asWritten: true,
    },
  ],
}

/** The Week before any of it was done. */
export const SAMPLE_WEEK_AHEAD: WeekCard = {
  ...SAMPLE_WEEK_CARD,
  done: { seconds: 0, trainingLoad: 0 },
  workouts: SAMPLE_WEEK_CARD.workouts.map((each) => ({
    ...each,
    status: 'planned',
  })),
  activities: [],
}

/** The tempo cut short: 6 of its 20 minutes, below the heart rate band. */
export const SAMPLE_WORKOUT_CARD: WorkoutCard = {
  kind: 'workout',
  activityId: '0193f0a0-0000-7000-8000-0000000000a2',
  workoutId: '0193f0a0-0000-7000-8000-000000000001',
  date: '2026-12-15',
  sport: 'running',
  effort: 6,
  comparison: {
    completion: 'partly-completed',
    time: { planned: 45 * 60, done: 40 * 60, verdict: 'under' },
    trainingLoad: { planned: 52, done: 48, verdict: 'under' },
    steps: [
      {
        kind: 'warm-up',
        time: { planned: 15 * 60, done: 15 * 60, verdict: 'on-target' },
        pace: null,
        power: null,
        heartRate: { low: 120, high: 140, done: 132, verdict: 'on-target' },
        trainingLoad: null,
      },
      {
        kind: 'work',
        time: { planned: 20 * 60, done: 6 * 60, verdict: 'under' },
        pace: null,
        power: null,
        heartRate: { low: 152, high: 157, done: 136, verdict: 'under' },
        trainingLoad: null,
      },
      {
        kind: 'cool-down',
        time: { planned: 10 * 60, done: 19 * 60, verdict: 'over' },
        pace: null,
        power: null,
        heartRate: { low: 110, high: 135, done: 128, verdict: 'on-target' },
        trainingLoad: null,
      },
    ],
  },
}

/** Go easier, with HRV below its Usual Range. */
export const SAMPLE_READINESS_CARD: ReadinessCard = {
  kind: 'readiness',
  day: SAMPLE_TODAY,
  judgement: 'go-easier',
  reasons: [{ code: 'off', params: { part: 'hrv' } }],
  parts: [
    {
      part: 'hrv',
      value: 41,
      usualRange: { low: 45, high: 62 },
      position: 'below',
      quality: 'today',
    },
    {
      part: 'sleep',
      value: 7 * 3600 + 12 * 60,
      usualRange: { low: 400 * 60, high: 485 * 60 },
      position: 'within',
      quality: 'today',
    },
    {
      part: 'resting-heart-rate',
      value: 51,
      usualRange: { low: 47, high: 53 },
      position: 'within',
      quality: 'today',
    },
    {
      part: 'energy',
      value: null,
      usualRange: null,
      position: null,
      quality: 'today',
    },
  ],
}

/** A marathon in April, with its minimum Target possible and its stretch Target unlikely. */
export const SAMPLE_FORECAST_CARD: ForecastCard = {
  kind: 'forecast',
  goalEventId: '0193f0a0-0000-7000-8000-0000000000e1',
  name: 'Rotterdam Marathon',
  date: '2027-04-11',
  sport: 'running',
  priority: 'A',
  workedOutOn: SAMPLE_TODAY,
  confidence: 'medium',
  today: {
    fastestSeconds: 12_780,
    likelySeconds: 13_320,
    slowestSeconds: 13_860,
  },
  onTheDay: {
    fastestSeconds: 12_240,
    likelySeconds: 12_660,
    slowestSeconds: 13_080,
  },
  targets: [
    {
      which: 'minimum',
      target: { kind: 'time', seconds: 12_600 },
      outlook: 'possible',
    },
    {
      which: 'stretch',
      target: { kind: 'time', seconds: 12_000 },
      outlook: 'unlikely',
    },
  ],
  gaps: [],
}

/** A Forecast with no range yet. */
export const SAMPLE_FORECAST_NO_RANGE: ForecastCard = {
  ...SAMPLE_FORECAST_CARD,
  today: null,
  onTheDay: null,
  targets: [],
  gaps: [{ code: 'no-threshold', params: { sport: 'running' } }],
}
