import * as schema from '@/db/schema'
import type { PhoneDatabase } from '@/update/update'

export const PAIN_REPORT_TABLES = [schema.painReports]

/** Every Pain Report on the phone, those not sent yet included. */
export const readPainReports = (db: PhoneDatabase) =>
  db.select().from(schema.painReports).all()

export const SENT_PAIN_TABLES = [schema.confirmedPainReports]

/** The Pain Reports TrainWise has. */
export const readSentPain = (db: PhoneDatabase) =>
  db
    .select({ id: schema.confirmedPainReports.id })
    .from(schema.confirmedPainReports)
    .all()
