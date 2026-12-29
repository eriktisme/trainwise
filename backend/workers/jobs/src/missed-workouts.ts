import { whyNoAccess } from '@/domain/contexts/athletes'
import {
  answerMissedWorkouts,
  answerOpenMissedWorkouts,
} from '@/domain/contexts/planning'
import type { JobsConnection } from '@/domain/db/connection'
import type { LaunchSettings } from '@/domain/platform/launch'
import { messageIdFor, type QueuedMessage } from '@/domain/outbox'

import { type Delivered, handledAsAthlete, handledWithoutWork } from './handled'

const isDay = (value: unknown): value is string =>
  typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)

/*
 * Answers the Week of a Workout marked missed, or no longer missed, or
 * after any approval every Week with open Missed Workouts, with one Proposal
 * each, and withdraws a waiting one that no longer fits. The answer and the
 * record that the message was handled commit in one transaction, the
 * Athlete's, so a message delivered twice answers once, and the Proposal's ID
 * comes from the message, so drafting it again finds it. It acts for the
 * Athlete only through asRealAthlete, never for a Synthetic one.
 */
export const deliverMissedWorkout = async (
  connection: JobsConnection,
  message: QueuedMessage,
  launch: LaunchSettings
): Promise<Delivered> => {
  const { date } = message.payload
  const id = messageIdFor(`missed-workouts-proposal:${message.id}`)
  const everyWeek = message.type === 'answer missed workouts'
  if (!everyWeek && !isDay(date))
    return handledWithoutWork(connection, message, 'no day')
  return handledAsAthlete(connection, message, async (athlete) => {
    const noAccess = await whyNoAccess(athlete, launch)
    if (noAccess !== undefined) return noAccess
    const answered = everyWeek
      ? await answerOpenMissedWorkouts(athlete, { id })
      : [await answerMissedWorkouts(athlete, { id, day: String(date) })]
    return (
      answered
        .map(({ proposal, withdrawn }) => {
          const status =
            proposal.status === 'not drafted'
              ? proposal.reason
              : proposal.status
          return `${status}, ${withdrawn} withdrawn`
        })
        .join('; ') || 'nothing missed'
    )
  })
}
