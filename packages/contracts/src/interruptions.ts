import { z } from 'zod'

export const InterruptionType = z.enum([
  'holiday',
  'travel',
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
  startsOn: z.iso.date(),
  /** The last day it limits training, or null while it runs until cleared. */
  endsOn: z.iso.date().nullable(),
  restriction: Restriction.nullable(),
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
  endsOn: z.iso.date(),
})

export type EndInterruption = z.infer<typeof EndInterruption>

/** Why the API refused to add, change or end an Interruption. */
export const InterruptionRefusal = z.enum([
  'ends before start',
  'restriction needs medical type',
  'until cleared needs medical type',
  'ends later',
  'not found',
  'already exists',
])

export type InterruptionRefusal = z.infer<typeof InterruptionRefusal>
