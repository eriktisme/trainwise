import type { Start } from './waitlist-form'

/** The cookie /waitlist hands the answer page the address in, for a browser without JavaScript. */
export const ANSWER_EMAIL_COOKIE = 'waitlist-email'

const ANSWERS: readonly Start[] = ['joined', 'invalid', 'failed']

/** The answer in the answer page's address, or ready for anything else. */
export const answerOf = (value: unknown): Start =>
  ANSWERS.find((answer) => answer === value) ?? 'ready'
