import type { TestEnvironment } from '@evandam93/dev-env'
import { CoachEvent, CONSENT_WORDING, UpdatePage } from '@repo/contracts'
import { v7 as uuidv7 } from 'uuid'

import { setAvailability, signIn } from '@/domain/contexts/athletes'
import {
  addGoalEvent,
  approveSeasonPlan,
  draftSeasonPlan,
} from '@/domain/contexts/planning'
import type { Connection } from '@/domain/db/connection'
import type { localClerk } from '@/tests/clerk'
import {
  AVAILABILITY,
  command,
  halfMarathon,
  sendCommands,
  today,
} from '@/tests/season-plans'

type Clerk = Awaited<ReturnType<typeof localClerk>>

/** A script the fake Claude follows: call each tool in turn, then answer with what they returned. */
export const calling = (...calls: { name: string; input: object }[]) =>
  `call ${JSON.stringify(calls)}`

/** Sends one message to the Coach as the app does, and reads the whole stream of its answer; the Athlete turns the Coach on first unless `coachOff`. */
export const askCoach = async (
  environment: TestEnvironment,
  clerk: Clerk,
  userId: string,
  text: string,
  ids: {
    readonly id?: string
    readonly conversationId?: string
    readonly coachOff?: boolean
  } = {}
) => {
  if (ids.coachOff !== true)
    await sendCommands(environment, clerk, userId, [
      command('answerConsent', {
        consent: 'coach',
        agreed: true,
        wording: CONSENT_WORDING.coach,
      }),
    ])
  const response = await fetch(
    `${environment.services.api?.url}/v1/coach/messages`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${await clerk.sessionToken(userId)}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        id: ids.id ?? uuidv7(),
        conversationId: ids.conversationId ?? uuidv7(),
        text,
      }),
    }
  )
  const events = (await response.text())
    .split('\n')
    .filter((line) => line.startsWith('data: '))
    .map((line) => CoachEvent.parse(JSON.parse(line.slice('data: '.length))))
  const answer = events
    .flatMap((event) => (event.type === 'text' ? [event.text] : []))
    .join('')
  return { status: response.status, events, answer }
}

/** An Athlete with an approved Season Plan from today, for the Coach to read and change. */
export const approvedSeasonPlan = (worker: Connection, userId: string) =>
  worker.asUser(userId, async (user) => {
    const athlete = await signIn(user)
    const plan = uuidv7()
    await setAvailability(athlete, AVAILABILITY)
    await addGoalEvent(athlete, halfMarathon(), {
      id: uuidv7(),
      createdAt: new Date(),
    })
    await draftSeasonPlan(athlete, { id: plan, startsOn: today() })
    await approveSeasonPlan(athlete, { id: plan })
  })

/** An Update as the phone asks for it, which keeps Coach turns; `coachTurns: false` asks as a phone from before them. */
export const coachUpdateOf = async (
  environment: TestEnvironment,
  clerk: Clerk,
  userId: string,
  cursor?: string,
  { coachTurns = true }: { readonly coachTurns?: boolean } = {}
) => {
  const query = new URLSearchParams({
    ...(cursor === undefined ? {} : { cursor }),
    ...(coachTurns ? { coachTurns: '1' } : {}),
  })
  const response = await fetch(
    `${environment.services.api?.url}/v1/updates?${query.toString()}`,
    {
      headers: { Authorization: `Bearer ${await clerk.sessionToken(userId)}` },
    }
  )
  return UpdatePage.parse(await response.json())
}

/** The first option each Workout offers, for Workouts with one. */
export const offeredOptions = async (
  environment: TestEnvironment,
  clerk: Clerk,
  userId: string
) => {
  const { workoutOptions = [] } = await coachUpdateOf(
    environment,
    clerk,
    userId
  )
  return workoutOptions.flatMap(({ workoutId, options }) =>
    options
      .filter(({ breaks }) => breaks.length === 0)
      .slice(0, 1)
      .map(({ kind, date, swapWith }) => ({ workoutId, kind, date, swapWith }))
  )
}
