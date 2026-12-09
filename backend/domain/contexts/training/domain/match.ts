import type { Comparison } from './comparison'

/**
 * What became of an Activity on a day an approved Season Plan covers:
 * matched to a Workout without asking, unmatched and waiting for the
 * Athlete, or one of the Athlete's three answers to an unmatched one.
 */
export type Match =
  | {
      readonly status: 'matched' | 'replaced'
      readonly workoutId: string
      readonly workoutDate: string
      readonly comparison: Comparison
    }
  | { readonly status: 'unmatched' | 'extra' | 'not-training' }

export type MatchStatus = Match['status']

export const MATCH_STATUSES = [
  'matched',
  'unmatched',
  'replaced',
  'extra',
  'not-training',
] as const satisfies readonly MatchStatus[]

/** The Athlete's own answers, which matching never overwrites. */
export const isAnswered = (match: Match | null): boolean =>
  match !== null &&
  (match.status === 'replaced' ||
    match.status === 'extra' ||
    match.status === 'not-training')

// Each reason is stable, for code; each message is the one sentence the app shows the Athlete.
const REFUSALS = {
  'activity not found': 'That activity could not be found.',
  'activity not waiting':
    'This activity is not waiting for an answer: it matches a planned workout, or no plan covers its day.',
  'workout not found':
    'That workout is not in your plan within a week of this activity.',
  'workout already done': 'Another activity already counts as that workout.',
  'question not waiting':
    'There is no question about this activity to answer any more.',
} as const

export type MatchRefusal = keyof typeof REFUSALS

export type MatchAnswer =
  | { readonly status: 'accepted' }
  | {
      readonly status: 'refused'
      readonly reason: MatchRefusal
      readonly message: string
    }

export const ACCEPTED: MatchAnswer = { status: 'accepted' }

export const refused = (reason: MatchRefusal): MatchAnswer => ({
  status: 'refused',
  reason,
  message: REFUSALS[reason],
})
