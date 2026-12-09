import { z } from 'zod'

// A word the Training Engine uses, open, so an engine with a new one never stops an older phone's Update.
const EngineWord = z.string().min(1).max(64)

/** One checked way to change a Workout by hand, and the rules it would break, none when it is offered. */
export const WorkoutOption = z.object({
  /** `move`, `swap`, `shorten` or `ease`; the phone skips one it has no words for. */
  kind: EngineWord,
  /** The day the Workout would be on: another day of its Week for a move or a swap, its own otherwise. */
  date: z.iso.date(),
  /** For a swap, the ID of the Workout it trades days with; null otherwise. */
  swapWith: z.uuid().nullable(),
  /** The Workout's minutes and Training Load once changed. */
  minutes: z.number().nonnegative(),
  trainingLoad: z.number().nonnegative(),
  /** Its Week's Training Load and minutes once changed, to show against the Week as it is. */
  weekTrainingLoad: z.number().nonnegative(),
  weekMinutes: z.number().nonnegative(),
  /** Each rule it would break and the day it breaks it, such as `hard-days-together`; empty when it is offered. */
  breaks: z.array(z.object({ code: EngineWord, date: z.iso.date() })).max(100),
})

export type WorkoutOption = z.infer<typeof WorkoutOption>

/** The Workout Options of one Workout of the current Season Plan. */
export const WorkoutOptions = z.object({
  workoutId: z.uuid(),
  options: z.array(WorkoutOption).min(1).max(30),
})

export type WorkoutOptions = z.infer<typeof WorkoutOptions>

/** The payload of the command that drafts a Proposal from a Workout Option the Athlete chose. */
export const ChooseWorkoutOption = z.object({
  /** The Proposal it drafts, a UUIDv7 made on the phone, so the phone can find it in a later Update. */
  proposalId: z.uuid(),
  workoutId: z.uuid(),
  kind: z.enum(['move', 'swap', 'shorten', 'ease']),
  date: z.iso.date(),
  swapWith: z.uuid().nullable(),
})

export type ChooseWorkoutOption = z.infer<typeof ChooseWorkoutOption>
