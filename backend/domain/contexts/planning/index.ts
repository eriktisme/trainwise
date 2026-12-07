import type { CommandHandlers } from '@/domain/contexts/sync'
import type { AthleteScope } from '@/domain/db/connection'

import type { GoalEventPorts } from './app/ports'
import * as useCases from './app/goal-events'
import { postgresAthletesGoalEvents } from './adapters/postgres'

export type {
  Answer,
  GoalEvent,
  GoalEventRefusal,
  GoalEventSport,
  Priority,
  Target,
  TimeTarget,
} from './domain/goal-event'
export { goalEventsOf } from './queries/goal-events'

const portsFor = (athlete: AthleteScope): GoalEventPorts => ({
  goalEvents: postgresAthletesGoalEvents(athlete),
  now: () => new Date(),
})

/** The Commands this context owns, each answering in the Command's own transaction. */
export const planningCommands = {
  addGoalEvent: (athlete, payload, { createdAt }) =>
    useCases.addGoalEvent(portsFor(athlete), payload, createdAt),
  changeGoalEvent: (athlete, payload, { createdAt }) =>
    useCases.changeGoalEvent(portsFor(athlete), payload, createdAt),
  removeGoalEvent: (athlete, { id }) =>
    useCases.removeGoalEvent(portsFor(athlete), id),
} satisfies CommandHandlers<AthleteScope>

export const { addGoalEvent, changeGoalEvent, removeGoalEvent } =
  planningCommands
