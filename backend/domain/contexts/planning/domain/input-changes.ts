import type { GoalEvent, Interruption, PlanInput } from '@/domain/engine'
import { canonical } from '@/domain/platform/canonical'

/**
 * One change the Athlete made to what the Training Engine plans from, as a
 * Draft names what it was made from and a declined one what the plan leaves
 * out. Activities never count: they are what the Athlete did, not a change.
 */
export type InputChange =
  | {
      readonly kind:
        | 'goal-event-added'
        | 'goal-event-changed'
        | 'goal-event-removed'
      readonly name: string
      readonly date: string
    }
  | {
      readonly kind: 'time-off-added' | 'time-off-changed' | 'time-off-removed'
      readonly date: string
      /** Null while it runs until cleared. */
      readonly endsOn: string | null
    }
  | {
      readonly kind:
        | 'availability'
        | 'sports'
        | 'exercises'
        | 'thresholds'
        | 'pain'
    }

const byId = <T extends { readonly id: string }>(list: readonly T[]) =>
  new Map(list.map((each) => [each.id, each]))

// A course shapes only the Forecast, never the plan, so changing it alone changes nothing planned.
const planned = ({
  climbingMeters: _climbing,
  courseType: _type,
  ...event
}: GoalEvent) => canonical(event)

const goalEventChanges = (
  before: readonly GoalEvent[],
  after: readonly GoalEvent[]
): InputChange[] => {
  const was = byId(before)
  const now = byId(after)
  return [
    ...after.flatMap((event): InputChange[] => {
      const old = was.get(event.id)
      const { name, date } = event
      if (old === undefined) return [{ kind: 'goal-event-added', name, date }]
      return planned(old) === planned(event)
        ? []
        : [{ kind: 'goal-event-changed', name, date }]
    }),
    ...before
      .filter(({ id }) => !now.has(id))
      .map(({ name, date }): InputChange => ({
        kind: 'goal-event-removed',
        name,
        date,
      })),
  ]
}

const timeOffChanges = (
  before: readonly Interruption[],
  after: readonly Interruption[]
): InputChange[] => {
  const was = byId(before)
  const now = byId(after)
  return [
    ...after.flatMap((each): InputChange[] => {
      const old = was.get(each.id)
      const { startsOn: date, endsOn } = each
      if (old === undefined) return [{ kind: 'time-off-added', date, endsOn }]
      return canonical(old) === canonical(each)
        ? []
        : [{ kind: 'time-off-changed', date, endsOn }]
    }),
    ...before
      .filter(({ id }) => !now.has(id))
      .map(({ startsOn: date, endsOn }): InputChange => ({
        kind: 'time-off-removed',
        date,
        endsOn,
      })),
  ]
}

const differs = (a: unknown, b: unknown) => canonical(a) !== canonical(b)

const marksOf = (preferences: PlanInput['exercisePreferences']) => {
  const ids = (list: readonly { readonly hevyTemplateId: string }[] = []) => {
    const sorted = list.map(({ hevyTemplateId }) => hevyTemplateId)
    sorted.sort()
    return sorted
  }
  return { liked: ids(preferences?.liked), avoided: ids(preferences?.avoided) }
}

/**
 * What the Athlete changed between two inputs, read on the same first day:
 * each Goal Event and each time off by name and day, and the rest as one
 * line each, in the order a person reads a plan's settings.
 */
export const inputChanges = (
  before: PlanInput,
  after: PlanInput
): InputChange[] => [
  ...goalEventChanges(before.goalEvents, after.goalEvents),
  ...timeOffChanges(before.interruptions, after.interruptions),
  ...(differs(before.availability, after.availability)
    ? [{ kind: 'availability' } as const]
    : []),
  ...(differs(
    [before.sports, before.strengthFocus],
    [after.sports, after.strengthFocus]
  )
    ? [{ kind: 'sports' } as const]
    : []),
  // The exercises the Athlete likes and avoids, by Hevy ID alone, so a title renamed in Hevy changes nothing.
  ...(differs(
    marksOf(before.exercisePreferences),
    marksOf(after.exercisePreferences)
  )
    ? [{ kind: 'exercises' } as const]
    : []),
  ...(differs(before.thresholds, after.thresholds)
    ? [{ kind: 'thresholds' } as const]
    : []),
  // Only a new report: an old one leaves the input as the weeks pass, which the Athlete did not change.
  ...((after.painReports ?? []).some(
    ({ id }) => !(before.painReports ?? []).some((each) => each.id === id)
  )
    ? [{ kind: 'pain' } as const]
    : []),
]

/** The same change, whatever else differs, so a Draft can say which of its changes were declined before. */
export const sameChange = (a: InputChange, b: InputChange): boolean =>
  canonical(a) === canonical(b)
