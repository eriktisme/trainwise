import type { GoalEventRow } from '@/goal-events/rows'

import type { RaceInputs } from './rows'

/** A half marathon raced on Sunday 13 December 2026, for the gallery. */
const HALF: GoalEventRow = {
  id: 'g-half',
  name: 'City Half Marathon',
  date: '2026-12-13',
  sport: 'running',
  distanceMeters: 21_097,
  climbingMeters: null,
  courseType: null,
  priority: 'A',
  minimumTargetSeconds: 6300,
  stretchTargetSeconds: 6000,
}

const RANGE = {
  fastestSeconds: 6060,
  likelySeconds: 6180,
  slowestSeconds: 6300,
}

export const SAMPLE_RACE_DAY = '2026-12-14'

/** Raced inside its Forecast, with its recovery waiting. */
export const SAMPLE_RACE_INSIDE: RaceInputs = {
  races: [{ goalEventId: HALF.id, resultSeconds: 6192, forecast: RANGE }],
  goalEvents: [HALF],
  insights: [],
  proposals: [
    {
      id: 'p-recovery',
      seasonPlanId: 'v-1',
      draftedAt: new Date(2026, 11, 13, 20),
      reasons: [
        {
          code: 'race-recovery',
          params: {
            goalEvent: HALF.id,
            sport: 'running',
            minutes: 103,
            shortUntil: '2026-12-17',
            until: '2026-12-20',
            noRunningUntil: '2026-12-17',
          },
        },
      ],
      changes: [],
      exerciseLists: [],
      steps: [],
      targets: [],
      workoutReasons: null,
      answer: null,
    },
  ],
  forecasts: [],
}

/** Raced slower than its Forecast, with recovery over and nothing ahead. */
export const SAMPLE_RACE_SLOWER: RaceInputs = {
  ...SAMPLE_RACE_INSIDE,
  races: [{ goalEventId: HALF.id, resultSeconds: 6570, forecast: RANGE }],
  insights: [
    {
      id: 'i-next',
      kind: 'next-goal-event',
      reason: {
        code: 'recovered-nothing-ahead',
        params: { goalEvent: HALF.id, recoveredOn: '2026-12-20' },
      },
      suggests: null,
      raisedOn: '2026-12-21',
      win: false,
      notifies: true,
    },
  ],
}
