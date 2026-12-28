import type { PlannedWorkout } from '@repo/contracts'

import { startChange } from '@/subscription/start-change'
import type { Database } from '@/db/database'
import { withdrawWaiting } from '@/outbox/outbox'
import { newId } from '@/outbox/send'
import { updateNow } from '@/update/background'
import { showToast } from '@/ui/toast'

import { waitingChangeRow } from './hand-change'
import { changedWords, type HandChoice } from './move'

/**
 * Takes back a change by hand: one still waiting for signal never leaves
 * the phone, and one TrainWise already made is undone by another change.
 * Answers whether it was, which it is not once access ended.
 */
export const undoHandChange = (db: Database, changeId: string): boolean => {
  const waiting = waitingChangeRow(db, changeId)
  if (waiting !== undefined && withdrawWaiting(db, waiting)) return true
  return (
    startChange(db, (write) => {
      write({
        name: 'undoWorkoutChange',
        payload: { id: newId(), changeId },
      })
      void updateNow(db)
      return true
    }) ?? false
  )
}

/**
 * Applies a checked way to change a Workout at once, with no Proposal, and
 * offers Undo for a few seconds; the Update after that brings what TrainWise
 * made of it, and the other Workouts' checked days with it.
 */
export const applyHandChoice = (
  db: Database,
  choice: HandChoice,
  workout: PlannedWorkout,
  other: PlannedWorkout | undefined
): void => {
  startChange(db, (write) => {
    const changeId = newId()
    write({
      name: 'applyWorkoutOption',
      payload: { changeId, ...choice },
    })
    showToast({
      message: changedWords(workout, choice, other),
      onUndo: () => void undoHandChange(db, changeId),
      onExpire: () => void updateNow(db),
    })
  })
}

/** Moves a Workout back to the day a change took it from: undoing that change while it is not yet confirmed. */
export const moveBack = (
  db: Database,
  undo: string | null,
  choice: HandChoice,
  workout: PlannedWorkout
): void => {
  if (undo === null) {
    applyHandChoice(db, choice, workout, undefined)
    return
  }
  if (undoHandChange(db, undo))
    showToast({ message: changedWords(workout, choice, undefined) })
}
