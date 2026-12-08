import type { Availability, Interruption } from '@repo/contracts'
import { eq } from 'drizzle-orm'

import * as schema from '@/db/schema'
import { applyAdd, applyChange, applyRemove } from '@/goal-events/rows'
import { applyApprove } from '@/plan/rows'
import { whyRefused as whyAvailabilityRefused } from '@/availability/rules'
import { endedOn, whyRefused as whyTimeOffRefused } from '@/time-off/rules'
import type { PhoneDatabase } from '@/update/update'

import type { Applies } from './replay'

const AVAILABILITY_ID = 1

const setAvailability = (tx: PhoneDatabase, availability: Availability) => {
  // One TrainWise would refuse never shows, as it would vanish at the next rebuild anyway.
  if (whyAvailabilityRefused(availability) !== undefined) return
  const row = { id: AVAILABILITY_ID, ...availability }
  tx.insert(schema.availability)
    .values(row)
    .onConflictDoUpdate({ target: schema.availability.id, set: row })
    .run()
}

const valid = (interruption: Interruption) =>
  whyTimeOffRefused({
    ...interruption,
    easeBack: interruption.easeBack ?? false,
    tried: true,
  }) === undefined

const findInterruption = (tx: PhoneDatabase, id: string) =>
  tx
    .select()
    .from(schema.interruptions)
    .where(eq(schema.interruptions.id, id))
    .get()

const replaceInterruption = (tx: PhoneDatabase, interruption: Interruption) =>
  tx
    .update(schema.interruptions)
    .set(interruption)
    .where(eq(schema.interruptions.id, interruption.id))
    .run()

/**
 * What each Command does to the phone's own tables, next to its name in
 * `@repo/contracts`. Type-check fails while a Command has none, as the API's
 * registry does for handlers. Each follows the rules TrainWise applies, so
 * what a screen shows matches what TrainWise will make of it.
 */
export const COMMAND_APPLIES = {
  // It changes nothing TrainWise sends the phone.
  noop: () => undefined,
  addGoalEvent: applyAdd,
  changeGoalEvent: applyChange,
  removeGoalEvent: applyRemove,
  setAvailability,
  // A repeated add leaves the stored one as it is, as TrainWise does.
  addInterruption: (tx, interruption) => {
    if (!valid(interruption)) return
    tx.insert(schema.interruptions)
      .values(interruption)
      .onConflictDoNothing()
      .run()
  },
  // One that leaves out easeBack keeps the stored value, as TrainWise does.
  changeInterruption: (tx, change) => {
    const current = findInterruption(tx, change.id)
    if (current === undefined) return
    const changed = {
      ...change,
      easeBack: change.easeBack ?? current.easeBack,
    }
    if (valid(changed)) replaceInterruption(tx, changed)
  },
  endInterruption: (tx, { id, endsOn }) => {
    const current = findInterruption(tx, id)
    const ended = current && endedOn(current, endsOn)
    if (ended !== undefined) replaceInterruption(tx, ended)
  },
  removeInterruption: (tx, { id }) => {
    tx.delete(schema.interruptions).where(eq(schema.interruptions.id, id)).run()
  },
  // Only the Training Engine drafts, so the Draft arrives with an Update.
  draftSeasonPlan: () => undefined,
  approveSeasonPlan: applyApprove,
  // The phone keeps no Match yet, so an answer changes nothing a screen shows.
  explainActivity: () => undefined,
} satisfies Applies
