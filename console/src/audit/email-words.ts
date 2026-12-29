import type { EmailFailure } from '@repo/contracts'

/** Why an email did not go out, and what helps. */
export const FAILURE_WORDS: Readonly<Record<EmailFailure, string>> = {
  'not set up':
    'Sending email is not set up for trainwise.dev yet. The steps are in backend/first_deploy.md.',
  'address refused': 'This address takes no email from TrainWise.',
  'too many':
    'Cloudflare takes no more email from TrainWise for now. Try again later.',
  refused: 'Cloudflare refused the email. The fault is in Sentry.',
}
