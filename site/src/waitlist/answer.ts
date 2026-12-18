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
