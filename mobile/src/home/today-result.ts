import { type Comparison, comparisonHeadline } from '@/activities/compare'
import { EFFORTS } from '@/activities/effort'
import type { PhoneMatch } from '@/db/schema'
import { formatCount, formatDuration } from '@/format/format'
import type { Sport } from '@/ui/sport'

/** What Home's result row says about a done Workout. */
export interface WorkoutResult {
  /** "Done as planned · 4 of 4 blocks on pace", or "Done" before the comparison arrives. */
  readonly status: string
  /** Positive when it was done in full, caution when only partly. */
  readonly tone: 'positive' | 'caution'
  /** "1 h 32 of 1 h 30 · load 68 of 65 · felt 4, steady". */
  readonly facts: string
  /** Whether the comparison with the Workout still waits for the next Update. */
  readonly pending: boolean
}

const feltOf = (effort: number | null): string | undefined => {
  if (effort === null) return undefined
  const words = EFFORTS.find(({ value }) => value === effort)?.words
  return words === undefined ? `felt ${effort}` : `felt ${effort}, ${words}`
}

/** How the Activity that carried out today's Workout went, planned against done where the comparison has arrived. */
export const workoutResult = (activity: {
  readonly sport: Sport
  readonly durationSeconds: number
  readonly trainingLoad: number | null
  readonly effort: number | null
  readonly match: PhoneMatch | null
}): WorkoutResult => {
  const { match } = activity
  const comparison: Comparison | null =
    match !== null && 'comparison' in match ? match.comparison : null
  const time =
    comparison?.time == null
      ? formatDuration(activity.durationSeconds)
      : `${formatDuration(comparison.time.done)} of ${formatDuration(comparison.time.planned)}`
  const load =
    comparison?.trainingLoad == null
      ? activity.trainingLoad === null
        ? undefined
        : `load ${formatCount(activity.trainingLoad)}`
      : `load ${formatCount(comparison.trainingLoad.done)} of ${formatCount(comparison.trainingLoad.planned)}`
  const facts = [time, load, feltOf(activity.effort)]
    .filter((part) => part !== undefined)
    .join(' · ')
  if (comparison === null)
    return { status: 'Done', tone: 'positive', facts, pending: true }
  return {
    status: comparisonHeadline(comparison, activity.sport),
    tone: comparison.completion === 'completed' ? 'positive' : 'caution',
    facts,
    pending: false,
  }
}
