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
  // Already stored, even removed: a late repeat must not bring it back.
  if ((await goalEvents.find(event.id)) !== null) return ACCEPTED
  const refusal = refusalFor(event, earliestToday(madeAt, now()))
  if (refusal !== null) return refused(refusal)
  if ((await goalEvents.countLive()) >= MOST_GOAL_EVENTS)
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
  if (stored.removed) return refused('goal event removed')
  const refusal = refusalFor(event, earliestToday(madeAt, now()), stored.event)
  if (refusal !== null) return refused(refusal)
  await goalEvents.change(event)
  return ACCEPTED
}

export const removeGoalEvent = async (
  { goalEvents, now }: GoalEventPorts,
  id: string
): Promise<Answer> => {
  const stored = await goalEvents.find(id)
  if (stored === null) return refused('goal event not found')
  if (!stored.removed) await goalEvents.remove(id, now())
  return ACCEPTED
}
