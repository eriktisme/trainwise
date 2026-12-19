import type { ForecastRow } from './rows'

/*
 * Made-up Forecasts for the gallery, one for each hard case: a run with two
 * Targets, a ride with no power, a race far away, a race that gives up its
 * taper to another close by, thin data and nothing to go on. Not anyone's
 * real data.
 */

const at = (hours: number, minutes: number) => hours * 3600 + minutes * 60

const range = (fastest: number, likely: number, slowest: number) => ({
  fastestSeconds: fastest,
  likelySeconds: likely,
  slowestSeconds: slowest,
})

const RUN = { sport: 'running' }
const RIDE = { sport: 'cycling' }

const week = (weekOf: string, confidence: string, likely: number) => ({
  weekOf,
  day: weekOf,
  confidence,
  today: null,
  onTheDay: range(likely - 380, likely, likely + 380),
})

export const HALF_MARATHON: ForecastRow = {
  goalEventId: 'gallery-half',
  day: '2026-12-10',
  confidence: 'medium',
  today: range(at(1, 52), at(1, 55), at(1, 57)),
  onTheDay: range(at(1, 46), at(1, 52), at(1, 58)),
  targets: [
    {
      which: 'minimum',
      target: { kind: 'time', seconds: at(1, 55) },
      outlook: 'likely',
    },
    {
      which: 'stretch',
      target: { kind: 'time', seconds: at(1, 50) },
      outlook: 'possible',
    },
  ],
  factors: [
    { code: 'recent-efforts', params: { ...RUN, days: 5 } },
    { code: 'plan-followed', params: { due: 16, done: 14 } },
    { code: 'weeks-to-go', params: { weeks: 13.4 } },
  ],
  gaps: [{ code: 'threshold-old', params: { ...RUN, days: 104 } }],
  improvements: [{ code: 'refresh-threshold', params: RUN }],
  history: [
    week('2026-10-05', 'low', at(1, 56)),
    week('2026-10-12', 'low', at(1, 56)),
    week('2026-10-19', 'medium', at(1, 55)),
    week('2026-10-26', 'medium', at(1, 55)),
    week('2026-11-02', 'medium', at(1, 54)),
    week('2026-11-09', 'medium', at(1, 54)),
    week('2026-11-16', 'medium', at(1, 53)),
    week('2026-11-23', 'medium', at(1, 53)),
    week('2026-11-30', 'medium', at(1, 52)),
    week('2026-12-07', 'medium', at(1, 52)),
  ],
  phase: null,
  judgement: {
    kind: 'judged',
    strongPoint: {
      code: 'durability',
      params: { ...RUN, drift: 0.03, sessions: 4 },
    },
    limiter: {
      code: 'long-session',
      params: { ...RUN, longestMinutes: 95, neededMinutes: 115 },
    },
    help: {
      code: 'plan-reaches',
      params: { ...RUN, minutes: 115, on: '2027-01-31' },
    },
  },
}

// A B half marathon raced inside a marathon's taper, so it has none of its own.
export const CLOSE_HALF: ForecastRow = {
  ...HALF_MARATHON,
  goalEventId: 'gallery-close-half',
  onTheDay: range(at(1, 48), at(1, 54), at(2, 0)),
  gaps: [
    {
      code: 'gives-way',
      params: {
        goalEvent: 'gallery-marathon',
        taperWeeks: 0,
        wanted: 1,
        slowerBy: 0.02,
      },
    },
  ],
  improvements: [],
  history: [],
  phase: null,
  judgement: null,
}

export const RIDE_NO_POWER: ForecastRow = {
  goalEventId: 'gallery-sportive',
  day: '2026-12-10',
  confidence: 'low',
  today: range(at(4, 2), at(4, 25), at(5, 20)),
  onTheDay: range(at(3, 58), at(4, 20), at(5, 15)),
  targets: [
    { which: 'minimum', target: { kind: 'finish' }, outlook: 'likely' },
  ],
  factors: [{ code: 'recent-efforts', params: { ...RIDE, days: 2 } }],
  gaps: [
    { code: 'no-power', params: { ...RIDE, rides: 4 } },
    { code: 'course-unknown', params: {} },
  ],
  improvements: [{ code: 'ride-with-power', params: RIDE }],
  history: [],
  phase: null,
  judgement: {
    kind: 'judged',
    strongPoint: {
      code: 'long-session',
      params: { ...RIDE, longestMinutes: 280, neededMinutes: 265 },
    },
    limiter: {
      code: 'consistency',
      params: { kept: 4, judged: 7, phase: 'base' },
    },
    help: { code: 'keep-weeks', params: { weeks: 3, phase: 'base' } },
  },
}

export const FAR_MARATHON: ForecastRow = {
  goalEventId: 'gallery-marathon',
  day: '2026-12-10',
  confidence: 'medium',
  today: range(at(3, 52), at(4, 0), at(4, 8)),
  onTheDay: range(at(3, 36), at(3, 55), at(4, 14)),
  targets: [
    {
      which: 'minimum',
      target: { kind: 'time', seconds: at(3, 50) },
      outlook: 'possible',
    },
  ],
  factors: [{ code: 'weeks-to-go', params: { weeks: 44 } }],
  gaps: [],
  improvements: [],
  history: [],
  phase: null,
  judgement: null,
}

export const THIN_TEN_K: ForecastRow = {
  goalEventId: 'gallery-ten-k',
  day: '2026-12-10',
  confidence: 'low',
  today: range(at(0, 50), at(0, 54), at(0, 58)),
  onTheDay: range(at(0, 48), at(0, 52), at(0, 56)),
  targets: [
    {
      which: 'minimum',
      target: { kind: 'time', seconds: at(0, 50) },
      outlook: 'possible',
    },
  ],
  factors: [{ code: 'recent-efforts', params: { ...RUN, days: 1 } }],
  gaps: [
    { code: 'few-recent-efforts', params: { ...RUN, days: 1, needed: 3 } },
    { code: 'no-threshold', params: RUN },
  ],
  improvements: [
    { code: 'show-effort', params: RUN },
    { code: 'set-threshold', params: RUN },
  ],
  history: [],
  phase: null,
  judgement: {
    kind: 'waiting',
    params: { ...RUN, weeks: 1, weeksNeeded: 3, heartRate: 0, range: 1 },
  },
}

export const NOTHING_TO_GO_ON: ForecastRow = {
  ...THIN_TEN_K,
  goalEventId: 'gallery-nothing',
  today: null,
  onTheDay: null,
  targets: [],
  factors: [],
  gaps: [
    { code: 'no-recent-efforts', params: { ...RUN, days: 42 } },
    { code: 'no-threshold', params: RUN },
  ],
  judgement: {
    kind: 'waiting',
    params: { ...RUN, weeks: 0, weeksNeeded: 3, heartRate: 0, range: 0 },
  },
}

export const FAST_FIVE_K: ForecastRow = {
  goalEventId: 'gallery-five-k',
  day: '2026-12-10',
  confidence: 'high',
  today: range(at(0, 19) + 50, at(0, 20) + 10, at(0, 20) + 40),
  onTheDay: range(at(0, 19) + 30, at(0, 19) + 55, at(0, 20) + 25),
  targets: [
    {
      which: 'minimum',
      target: { kind: 'time', seconds: at(0, 20) },
      outlook: 'likely',
    },
    {
      which: 'stretch',
      target: { kind: 'time', seconds: at(0, 19) + 15 },
      outlook: 'unlikely',
    },
  ],
  factors: [{ code: 'weeks-to-go', params: { weeks: 0.6 } }],
  gaps: [],
  improvements: [],
  history: [],
  phase: null,
  judgement: null,
}
