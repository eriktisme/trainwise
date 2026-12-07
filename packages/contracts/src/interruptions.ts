import { z } from 'zod'

export const InterruptionType = z.enum([
  'holiday',
  'travel',
  'busy',
  'illness',
  'injury',
  'surgery',
])

export type InterruptionType = z.infer<typeof InterruptionType>

/** What the Athlete may still do during an illness, injury or surgery, which no Target overrides. */
export const Restriction = z.enum([
  'no-training',
  'no-running',
  'easy-only',
  'easy-cycling-only',
])

export type Restriction = z.infer<typeof Restriction>

// Bounds no real Interruption reaches, so whatever passes them the database can store.
const EARLIEST_DATE = '2000-01-01'
const LATEST_DATE = '2999-12-31'

/** An ISO 8601 calendar date, such as 2027-04-11, in 2000 to 2999. */
const Day = z.iso
  .date()
  .refine((date) => date >= EARLIEST_DATE && date <= LATEST_DATE)

/**
 * A dated period that limits training, as `GLOSSARY.md` defines it. On screen
 * it is called time off. It holds no notes: an illness, injury or surgery is
 * health data, so only its type and restriction travel.
 */
export const Interruption = z.object({
  /** A UUIDv7, made on the phone. */
  id: z.uuid(),
  type: InterruptionType,
  /** The first day it limits training. */
  startsOn: Day,
  /** The last day it limits training, or null while it runs until cleared. */
  endsOn: Day.nullable(),
  restriction: Restriction.nullable(),
  /**
   * A busy period only: whether training eases back in once it ends. A
   * payload that leaves it out adds false, or keeps the stored value on a
   * change; an Update always sends it.
   */
  easeBack: z.boolean().optional(),
})

export type Interruption = z.infer<typeof Interruption>

export const AddInterruption = Interruption

export type AddInterruption = z.infer<typeof AddInterruption>

/** Replaces everything but the ID. */
export const ChangeInterruption = Interruption

export type ChangeInterruption = z.infer<typeof ChangeInterruption>

/** Gives an Interruption its last day, or an earlier one, such as the day an injury was cleared. */
export const EndInterruption = z.object({
  id: z.uuid(),
  endsOn: Day,
})

export type EndInterruption = z.infer<typeof EndInterruption>

/** Takes an Interruption away for good, such as one added by mistake. */
export const RemoveInterruption = z.object({ id: z.uuid() })

export type RemoveInterruption = z.infer<typeof RemoveInterruption>

/** Why the API refused to add, change or end an Interruption. */
export const InterruptionRefusal = z.enum([
  'ends before start',
  'restriction needs medical type',
  'until cleared needs medical type',
  'ease back in needs busy',
  'ends later',
  'not found',
  'already exists',
])

export type InterruptionRefusal = z.infer<typeof InterruptionRefusal>
