import type { TestEnvironment } from '@evandam93/dev-env'
import { CoachEvent, CONSENT_WORDING } from '@repo/contracts'
import { v7 as uuidv7 } from 'uuid'

import type { localClerk } from '@/tests/clerk'
import { command, sendCommands } from '@/tests/season-plans'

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
