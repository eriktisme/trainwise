/*
 * Freezes each Synthetic Athlete's season of Wellness, daily Training Load
 * and the kind of each session into inputs/readiness.json for the golden
 * Readiness and Check-ins. Run it only to change
 * the frozen data on purpose, then read the diff:
 * `pnpm --filter backend exec tsx domain/engine/golden/freeze-readiness.ts`.
 */
import { writeFileSync } from 'node:fs'

import { dayIn } from '@/domain/platform/time-zone'
import { momentAt } from '@/domain/simulation/fast-forward/clock'
import { ROSTER } from '@/domain/simulation/roster'
import { simulateSeason } from '@/domain/simulation/season'

// The golden scenarios' first day; 24 weeks before it hold two-event's illness and the build after it.
const FIRST_DAY = '2027-01-04'
const WEEKS = 24

// The kind of Workout each simulated session stands for, by its name, since the roster's own easy runs differ in intensity.
const KIND_OF: Readonly<Record<string, 'easy' | 'long' | 'hard' | 'strength'>> =
  {
    'Easy run': 'easy',
    Mobility: 'easy',
    Strength: 'strength',
    'Long run': 'long',
    'Long ride': 'long',
    'Track intervals': 'hard',
    'Threshold run': 'hard',
    'Tempo ride': 'hard',
    'Sweet spot ride': 'hard',
    'Hard ride': 'hard',
  }

const frozen = Object.fromEntries(
  ROSTER.map((athlete) => {
    // Its first day's start where the athlete lives, so every week is whole and each day is theirs.
    const dayOf = (at: Date): string => dayIn(at, athlete.timeZone)
    const { activities, wellness } = simulateSeason(athlete, {
      seed: 'golden-readiness',
      endsOn: momentAt(FIRST_DAY, 0, athlete.timeZone),
      weeks: WEEKS,
    })
    const loads = new Map<string, number>()
    for (const { startedAt, trainingLoad } of activities) {
      const day = dayOf(startedAt)
      loads.set(day, (loads.get(day) ?? 0) + trainingLoad)
    }
    return [
      athlete.key,
      {
        wellness,
        loads: [...loads].map(([day, trainingLoad]) => ({ day, trainingLoad })),
        workouts: activities.map(({ startedAt, name }) => {
          const kind = KIND_OF[name]
          if (kind === undefined) throw new Error(`No kind for ${name}.`)
          return { day: dayOf(startedAt), kind }
        }),
      },
    ]
  })
)

writeFileSync(
  // From backend/, where the pnpm command above runs it.
  'domain/engine/golden/inputs/readiness.json',
  `${JSON.stringify(frozen)}\n`
)
