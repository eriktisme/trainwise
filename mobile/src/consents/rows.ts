import type { AnswerConsent, Consent, Consents } from '@repo/contracts'
import * as schema from '@/db/schema'
import type { PhoneDatabase } from '@/update/update'

const ROW = 1

type Row = typeof schema.consents.$inferSelect

/** What the phone shows of the Athlete's answers, their unsent ones included. */
export interface HeldConsents {
  /** Whether an Update has brought TrainWise's answers, so a missing one means none was given. */
  readonly known: boolean
  readonly healthData: boolean
  /** Null until the Athlete answered. */
  readonly coach: boolean | null
  readonly appUse: boolean | null
}

const heldOf = (row: Row | undefined, known: boolean): HeldConsents => ({
  known,
  healthData: row?.healthDataWording != null,
  coach: row?.coachAgreed ?? null,
  appUse: row?.appUseAgreed ?? null,
})

export const readConsents = (db: PhoneDatabase): HeldConsents =>
  heldOf(
    db.select().from(schema.consents).get(),
    db.select().from(schema.confirmedConsents).get() !== undefined
  )

/** Whether TrainWise itself has the Athlete's Allow, which product events wait for. */
export const readConfirmedAppUse = (db: PhoneDatabase): boolean =>
  db.select().from(schema.confirmedConsents).get()?.appUseAgreed === true

export const CONSENT_TABLES = [schema.consents, schema.confirmedConsents]

const rowOf = (consents: Consents): Row => ({
  id: ROW,
  healthDataWording: consents.healthData?.wording ?? null,
  coachAgreed: consents.coach?.agreed ?? null,
  coachWording: consents.coach?.wording ?? null,
  appUseAgreed: consents.appUse?.agreed ?? null,
  appUseWording: consents.appUse?.wording ?? null,
})

/** Whole on every page, as the Coach Settings are; a row even with no answers, so the phone knows none was given. */
export const replaceConsents = (tx: PhoneDatabase, consents: Consents) => {
  const row = rowOf(consents)
  for (const table of [schema.confirmedConsents, schema.consents])
    tx.insert(table)
      .values(row)
      .onConflictDoUpdate({ target: table.id, set: row })
      .run()
}

const COLUMNS: Record<
  Consent,
  (agreed: boolean, wording: number) => Partial<Row>
> = {
  'health data': (_, wording) => ({ healthDataWording: wording }),
  coach: (coachAgreed, coachWording) => ({ coachAgreed, coachWording }),
  'app use': (appUseAgreed, appUseWording) => ({ appUseAgreed, appUseWording }),
}

/** Applies an answer to what the phone shows, as TrainWise keeps it; health data is never taken back. */
export const applyAnswerConsent = (
  tx: PhoneDatabase,
  { consent, agreed, wording }: AnswerConsent
) => {
  if (consent === 'health data' && !agreed) return
  const held = tx.select().from(schema.consents).get()
  const row = {
    ...(held ?? rowOf({ healthData: null, coach: null, appUse: null })),
    ...COLUMNS[consent](agreed, wording),
  }
  tx.insert(schema.consents)
    .values(row)
    .onConflictDoUpdate({ target: schema.consents.id, set: row })
    .run()
}
