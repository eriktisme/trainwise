import { z } from 'zod'

/**
 * What the Athlete is asked to agree to: TrainWise using their training and
 * health data, the Coach sending what it needs to Anthropic, and TrainWise
 * learning how they use the app through PostHog.
 */
export const Consent = z.enum(['health data', 'coach', 'app use'])

export type Consent = z.infer<typeof Consent>

/**
 * The version of the words each consent was asked in. A change to the words
 * that changes what the Athlete agrees to raises it, so the app can ask again.
 */
export const CONSENT_WORDING: Readonly<Record<Consent, number>> = {
  'health data': 1,
  coach: 1,
  'app use': 1,
}

/** One answer the Athlete gave, and the version of the words they saw. */
export const ConsentAnswer = z.object({
  agreed: z.boolean(),
  wording: z.number().int().positive(),
})

export type ConsentAnswer = z.infer<typeof ConsentAnswer>

/** Each consent's answer, null until the Athlete gave one; health data is only ever agreed. */
export const Consents = z.object({
  healthData: ConsentAnswer.nullable(),
  coach: ConsentAnswer.nullable(),
  appUse: ConsentAnswer.nullable(),
})

export type Consents = z.infer<typeof Consents>

/** The payload of `answerConsent`: the Athlete agreed or said no, to the words of that version. */
export const AnswerConsent = z.object({
  consent: Consent,
  agreed: z.boolean(),
  wording: z.number().int().positive(),
})

export type AnswerConsent = z.infer<typeof AnswerConsent>

/** Why `answerConsent` was refused: health data is withdrawn only by deleting the account. */
export const ConsentRefusal = z.enum(['withdrawn by deleting the account'])

export type ConsentRefusal = z.infer<typeof ConsentRefusal>
