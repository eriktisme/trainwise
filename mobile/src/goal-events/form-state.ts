import type { CommandPayload, GoalEvent } from '@repo/contracts'

import {
  checkGoalEvent,
  type GoalEventInput,
  type GoalEventProblems,
} from './form'

export interface GoalEventFormState {
  readonly input: GoalEventInput
  /** Today, YYYY-MM-DD, as of when the calendar last opened, or null while it never has. */
  readonly today: string | null
  /** Whether the calendar is open under the date. */
  readonly picking: boolean
  readonly problems: GoalEventProblems
  /** Set once the change is saved, so a second tap on Save does nothing. */
  readonly saved: boolean
  /** A new Goal Event's ID, made at the first save and kept, so every save sends the same one. */
  readonly newEventId: string | null
  /** Counts the preset distances chosen, so the distance field, which keeps its own text, is made afresh with each. */
  readonly presets: number
}

export type GoalEventFormAction =
  | { readonly type: 'edit'; readonly change: Partial<GoalEventInput> }
  | { readonly type: 'pick' }
  | { readonly type: 'preset'; readonly distance: string }
  | { readonly type: 'save' }

type GoalEventCommand =
  | {
      readonly name: 'addGoalEvent'
      readonly payload: CommandPayload<'addGoalEvent'>
    }
  | {
      readonly name: 'changeGoalEvent'
      readonly payload: CommandPayload<'changeGoalEvent'>
    }

export interface GoalEventFormDeps {
  /** The Goal Event being changed, or null when adding one. */
  readonly event: GoalEvent | null
  /** How many Goal Events the Athlete has, to refuse one past the limit. */
  readonly others: number
  /** Today on the phone, YYYY-MM-DD. */
  readonly today: () => string
  /** Makes a new ID. */
  readonly newId: () => string
  readonly save: (command: GoalEventCommand) => void
  /** Leaves the form once it is saved. */
  readonly done: () => void
}

export const startGoalEventForm = (
  input: GoalEventInput
): GoalEventFormState => ({
  input,
  today: null,
  picking: false,
  problems: {},
  saved: false,
  newEventId: null,
  presets: 0,
})

/** The add or change Goal Event form: what each edit, calendar toggle and save does. */
export const goalEventFormReducer =
  ({ event, others, today, newId, save, done }: GoalEventFormDeps) =>
  (
    current: GoalEventFormState,
    action: GoalEventFormAction
  ): GoalEventFormState => {
    if (action.type === 'edit') {
      const problems = { ...current.problems }
      for (const field of Object.keys(action.change))
        delete problems[field as keyof GoalEventProblems]
      return {
        ...current,
        input: { ...current.input, ...action.change },
        problems,
      }
    }
    if (action.type === 'preset') {
      const problems = { ...current.problems }
      delete problems.distance
      return {
        ...current,
        input: { ...current.input, distance: action.distance },
        problems,
        presets: current.presets + 1,
      }
    }
    if (action.type === 'pick') {
      const day = today()
      // iOS's calendar opens on a day and only reports a change, so tapping
      // that day, or leaving the wheels on it, would choose nothing. Opening
      // it with no date chooses the day it opens on, in the field too.
      if (current.picking || current.input.date !== null)
        return { ...current, today: day, picking: !current.picking }
      const problems = { ...current.problems }
      delete problems.date
      return {
        ...current,
        input: { ...current.input, date: day },
        today: day,
        picking: true,
        problems,
      }
    }
    if (current.saved) return current
    const checked = checkGoalEvent(current.input, today(), {
      keptDate: event?.date ?? null,
      others: event === null ? others : 0,
    })
    const newEventId = current.newEventId ?? newId()
    if (!checked.ok)
      return { ...current, problems: checked.problems, newEventId }
    save(
      event === null
        ? {
            name: 'addGoalEvent',
            payload: { id: newEventId, ...checked.event },
          }
        : {
            name: 'changeGoalEvent',
            payload: { id: event.id, ...checked.event },
          }
    )
    done()
    return { ...current, problems: {}, saved: true, newEventId }
  }
