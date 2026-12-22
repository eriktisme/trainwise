import type { Start } from './waitlist-form'

export const ANSWER_EMAIL_COOKIE = 'waitlist-email'

const ANSWERS: readonly Start[] = [
  'joined',
  'invalid',
  'unverified',
  'failed',
  'needs-javascript',
]

export const answerOf = (value: unknown): Start =>
  ANSWERS.find((answer) => answer === value) ?? 'ready'

// The form's field, and the answer page's parameter that keeps the box ticked without JavaScript.
export const SEASON_LOG_FIELD = 'seasonLog'
