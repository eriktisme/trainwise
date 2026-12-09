import { asRealAthlete } from '@/domain/contexts/athletes'
import {
  answerMissedWorkouts,
  answerOpenMissedWorkouts,
} from '@/domain/contexts/planning'
import type { JobsConnection } from '@/domain/db/connection'
import {
  handleOnce,
  messageIdFor,
  type QueuedMessage,
  recordHandledIn,
} from '@/domain/outbox'

/** Rolls back an answer whose message turned out to be handled already. */
class AlreadyHandled extends Error {
  override readonly name = 'AlreadyHandled'
}

const noWork = async () => {}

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
  message: QueuedMessage
): Promise<{
  readonly delivered: 'handled' | 'duplicate'
  readonly outcome: string
}> => {
  const { date } = message.payload
  const id = messageIdFor(`missed-workouts-proposal:${message.id}`)
  const everyWeek = message.type === 'answer missed workouts'
  const outcome =
    !everyWeek && !isDay(date)
      ? 'no day'
      : await asRealAthlete(connection, message.athleteId, async (athlete) => {
          const answered = everyWeek
            ? await answerOpenMissedWorkouts(athlete, { id })
            : [await answerMissedWorkouts(athlete, { id, day: String(date) })]
          if (!(await recordHandledIn(athlete, message.id)))
            throw new AlreadyHandled()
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
        }).catch((error: unknown) => {
          if (error instanceof AlreadyHandled) return 'already handled'
          throw error
        })
  // A Synthetic Athlete, a repeat or a message without a day is only recorded or counted, as handleOnce does.
  if (
    outcome === undefined ||
    outcome === 'already handled' ||
    outcome === 'no day'
  )
    return {
      delivered: await handleOnce(connection, message, noWork),
      outcome: outcome ?? 'not a real athlete',
    }
  return { delivered: 'handled', outcome }
}
