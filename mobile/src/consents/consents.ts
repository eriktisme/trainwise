import {
  type AnswerConsent,
  type Consent,
  CONSENT_WORDING,
} from '@repo/contracts'
import { and, eq } from 'drizzle-orm'

import type { Database } from '@/db/database'
import { useLiveQuery } from '@/db/live-query'
import * as schema from '@/db/schema'
import { saveChange } from '@/outbox/send'

import { CONSENT_TABLES, type HeldConsents, readConsents } from './rows'

export const useConsents = (): HeldConsents =>
  useLiveQuery(readConsents, CONSENT_TABLES)

/** Saves the Athlete's answer to the words this build shows. */
export const answerConsent = (
  db: Database,
  consent: Consent,
  agreed: boolean
): void => {
  saveChange(db, {
    name: 'answerConsent',
    payload: { consent, agreed, wording: CONSENT_WORDING[consent] },
  })
}

/** Whether an answer to this consent still waits to reach TrainWise. */
export const readWaiting = (db: Database, consent: Consent): boolean =>
  db
    .select({ payload: schema.outbox.payload })
    .from(schema.outbox)
    .where(
      and(
        eq(schema.outbox.name, 'answerConsent'),
        eq(schema.outbox.status, 'waiting')
      )
    )
    .all()
    .some(({ payload }) => (payload as AnswerConsent).consent === consent)
