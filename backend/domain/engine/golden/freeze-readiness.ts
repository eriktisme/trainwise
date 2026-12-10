/*
 * Freezes each Synthetic Athlete's season of Wellness, daily Training Load
 * and the kind of each session into inputs/readiness.json for the golden
 * Readiness and Check-ins. Run it only to change
 * the frozen data on purpose, then read the diff:
 * `pnpm --filter backend exec tsx domain/engine/golden/freeze-readiness.ts`.
 */
import { writeFileSync } from 'node:fs'

import { ROSTER } from '@/domain/simulation/roster'
import { simulateSeason } from '@/domain/simulation/season'

// The golden scenarios' first day; 24 weeks before it hold two-event's illness and the build after it.
const ENDS_ON = new Date('2027-01-04T00:00:00Z')
const WEEKS = 24

const dayOf = (at: Date): string => at.toISOString().slice(0, 10)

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
    const { activities, wellness } = simulateSeason(athlete, {
      seed: 'golden-readiness',
      endsOn: ENDS_ON,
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
