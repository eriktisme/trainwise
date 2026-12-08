import type { AppStateStatus } from 'react-native'

/** Just what a refresh needs to know of the Intervals.icu state. */
interface Answer {
  readonly status: string
}

/**
 * What a quiet refresh of the connection should leave, or undefined to leave
 * things as they are: a refresh that an action overtook, such as connecting
 * while it waited, is dropped; a known answer is kept over no answer; and
 * the same answer again changes nothing.
 */
export const afterRefresh = <T extends Answer>(
  current: T,
  next: T,
  overtaken: boolean
): T | undefined => {
  if (overtaken) return undefined
  if (next.status === 'unknown' && isAnswer(current)) return undefined
  if (JSON.stringify(next) === JSON.stringify(current)) return undefined
  return next
}

const isAnswer = (state: Answer): boolean =>
  state.status !== 'checking' && state.status !== 'unknown'

/** Whether the app came back after being away, not just after a sheet or Control Centre covered it. */
export const cameBack = (
  previous: string | null | undefined,
  next: AppStateStatus
): boolean => previous === 'background' && next === 'active'
