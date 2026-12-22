import type { TestEnvironment } from '@evandam93/dev-env'
import type { CommandPayload } from '@repo/contracts'
import { v7 as uuidv7 } from 'uuid'
import { expect } from 'vitest'

import type { SeasonPlan } from '@/domain/engine'
import type { localClerk } from '@/tests/clerk'
import { asOwner } from '@/tests/jobs'
import {
  command,
  currentVersionOf,
  sendCommands,
  today,
} from '@/tests/season-plans'

type Clerk = Awaited<ReturnType<typeof localClerk>>

const HOUR_MS = 60 * 60 * 1000

type OnTheWatch = { date: string; type: string; minutes: number }

const byDay = (a: OnTheWatch, b: OnTheWatch) =>
  `${a.date} ${a.type} ${a.minutes}` < `${b.date} ${b.type} ${b.minutes}`
    ? -1
    : 1

// The furthest east, where a day begins first.
const furthestEastIn = (days: number) =>
  new Date(Date.now() + (days * 24 + 14) * HOUR_MS).toISOString().slice(0, 10)

/** What an approved Season Plan puts on an Athlete's watch, and what the fake Intervals.icu's calendar holds. */
export const watching = (
  environment: TestEnvironment,
  clerk: Clerk,
  ownerUrl: string
) => {
  /** Drafts from this Availability and approves it, as the phone does, and answers the approved Version. */
  const approvePlan = async (
    user: string,
    availability: CommandPayload<'setAvailability'>
  ) => {
    const id = uuidv7()
    const answers = await sendCommands(environment, clerk, user, [
      command('setAvailability', availability),
      command('draftSeasonPlan', { id, startsOn: today() }),
      command('approveSeasonPlan', { id }),
    ])
    expect(answers.map(({ status }) => status)).toEqual([
      'accepted',
      'accepted',
      'accepted',
    ])
    // Not always the Draft: one changing a day up to today is approved with that day kept.
    return String(await currentVersionOf(ownerUrl, user))
  }

  /** The runs and rides the approved plan holds for the seven days not yet begun anywhere but in the furthest east. */
  const plannedFor = async (versionId: string): Promise<OnTheWatch[]> => {
    const [row] = await asOwner(
      ownerUrl,
      'select plan from planning.season_plan_versions where id = $1',
      [versionId]
    )
    const plan = row?.plan as SeasonPlan
    const [from, to] = [furthestEastIn(0), furthestEastIn(6)]
    return plan.phases
      .flatMap((phase) => phase.weeks.flatMap((week) => week.workouts))
      .filter(
        (workout) =>
          (workout.sport === 'running' || workout.sport === 'cycling') &&
          workout.kind !== 'goal-event' &&
          workout.date >= from &&
          workout.date <= to
      )
      .map((workout) => ({
        date: `${workout.date}T00:00:00`,
        type: workout.sport === 'running' ? 'Run' : 'Ride',
        minutes: 'minutes' in workout ? workout.minutes : 0,
      }))
      .toSorted(byDay)
  }

  /** Only the Athlete's own events, since the fake holds every calendar. */
  const eventsOf = async (athleteId: string) => {
    const response = await fetch(
      `${environment.services.intervals?.url}/_fake/events`
    )
    const { events } = (await response.json()) as {
      events: {
        id: number
        external_id: string | null
        start_date_local: string
        type: string
        moving_time: number
      }[]
    }
    return events.filter(({ external_id }) =>
      external_id?.startsWith(`trainwise:${athleteId}:`)
    )
  }

  const workoutsOn = async (athleteId: string): Promise<OnTheWatch[]> =>
    (await eventsOf(athleteId))
      .map((event) => ({
        date: event.start_date_local,
        type: event.type,
        minutes: event.moving_time / 60,
      }))
      .toSorted(byDay)

  return { approvePlan, plannedFor, eventsOf, workoutsOn }
}
