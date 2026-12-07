import {
  ACCEPTED,
  type Answer,
  earliestToday,
  type GoalEvent,
  refusalFor,
  MOST_GOAL_EVENTS,
  refused,
} from '../domain/goal-event'
import type { GoalEventPorts } from './ports'

// A Goal Event's ID is made on the phone, so a repeated command finds it and changes nothing.

export const addGoalEvent = async (
  { goalEvents, now }: GoalEventPorts,
  event: GoalEvent,
  madeAt: Date
): Promise<Answer> => {
  if ((await goalEvents.find(event.id)) !== null) return ACCEPTED
  const refusal = refusalFor(event, earliestToday(madeAt, now()))
  if (refusal !== null) return refused(refusal)
  if ((await goalEvents.count()) >= MOST_GOAL_EVENTS)
    return refused('too many goal events')
  await goalEvents.add(event)
  return ACCEPTED
}

export const changeGoalEvent = async (
  { goalEvents, now }: GoalEventPorts,
  event: GoalEvent,
  madeAt: Date
): Promise<Answer> => {
  const stored = await goalEvents.find(event.id)
  if (stored === null) return refused('goal event not found')
  const refusal = refusalFor(event, earliestToday(madeAt, now()), stored)
  if (refusal !== null) return refused(refusal)
  await goalEvents.change(event)
  return ACCEPTED
}

// Deleted outright: the sync ledger answers a repeated Command, so nothing needs the row to stay.
export const removeGoalEvent = async (
  { goalEvents }: GoalEventPorts,
  id: string
): Promise<Answer> => {
  if ((await goalEvents.find(id)) === null)
    return refused('goal event not found')
  await goalEvents.remove(id)
  return ACCEPTED
}
