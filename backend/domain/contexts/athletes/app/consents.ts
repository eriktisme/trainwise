import type {
  AnswerConsent,
  Consent,
  ConsentAnswer,
  ConsentRefusal,
  Consents,
} from '@repo/contracts'

import { accepted, type Outcome, refused } from './outcome'
import type { AthletesConsents } from './ports'

const KEYS: Record<Consent, keyof Consents> = {
  'health data': 'healthData',
  coach: 'coach',
  'app use': 'appUse',
}

/**
 * Keeps the Athlete's answer, given at `at`, with the version of the words
 * they saw. The same answer again keeps when it was first given, so a
 * Command sent twice changes nothing. Health data is withdrawn only by
 * deleting the account, which erases what it allowed.
 */
export const answerConsent = async (
  consents: AthletesConsents,
  { consent, agreed, wording }: AnswerConsent,
  at: Date
): Promise<Outcome<ConsentRefusal>> => {
  if (consent === 'health data' && !agreed)
    return refused('withdrawn by deleting the account')
  const held: ConsentAnswer | null = (await consents.read())[KEYS[consent]]
  if (held?.agreed === agreed && held.wording === wording) return accepted
  await consents.record(consent, { agreed, wording }, at)
  return accepted
}
