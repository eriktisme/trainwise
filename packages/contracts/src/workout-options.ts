import { z } from 'zod'

// A word the Training Engine uses, open, so an engine with a new one never stops an older phone's Update.
const EngineWord = z.string().min(1).max(64)

/** One checked way to change a Workout by hand, and the rules it would break, none when it is offered. */
export const WorkoutOption = z.object({
  /** `move`, `swap`, `share`, `shorten` or `ease`; the phone skips one it has no words for. A `share` moves it onto a day that already has a Workout, keeping both there. */
  kind: EngineWord,
  /** The day the Workout would be on: another day in reach for a move, a share or a swap, its own otherwise. */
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
  /** For a shorten or an ease, what the Workout becomes, so the phone can show it before the next Update; absent from an older API. */
  becomes: z
    .object({
      kind: EngineWord,
      template: EngineWord.nullable(),
      intervals: z
        .object({ repeats: z.int().positive(), minutes: z.number().positive() })
        .nullable(),
      zone: z.int().positive().nullable(),
    })
    .optional(),
})

export type WorkoutOption = z.infer<typeof WorkoutOption>

/** The Workout Options of one Workout of the current Season Plan. */
export const WorkoutOptions = z.object({
  workoutId: z.uuid(),
  // A move or share to each of up to 13 days in reach, a swap with each Workout on them, a shorten and an ease.
  options: z.array(WorkoutOption).min(1).max(60),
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

/** A Workout Option's kind as the Athlete applies one by hand. */
export const HandKind = z.enum(['move', 'swap', 'share', 'shorten', 'ease'])

/** The payload of the command that applies a Workout Option the Athlete chose by hand, at once, with no Proposal to accept. */
export const ApplyWorkoutOption = z.object({
  /** The change, a UUIDv7 made on the phone, which Undo names. */
  changeId: z.uuid(),
  workoutId: z.uuid(),
  kind: HandKind,
  date: z.iso.date(),
  swapWith: z.uuid().nullable(),
})

export type ApplyWorkoutOption = z.infer<typeof ApplyWorkoutOption>

/** The payload of the command that undoes a change made by hand, putting back the Workouts it changed. */
export const UndoWorkoutChange = z.object({
  /** This undo, a UUIDv7 made on the phone. */
  id: z.uuid(),
  /** The `changeId` of the `applyWorkoutOption` it undoes. */
  changeId: z.uuid(),
})

export type UndoWorkoutChange = z.infer<typeof UndoWorkoutChange>
