import { startTestEnvironment, type TestEnvironment } from '@evandam93/dev-env'
import {
  type Command,
  type CommandName,
  type CommandPayload,
  UpdatePage,
} from '@repo/contracts'
import { v7 as uuidv7 } from 'uuid'
import { beforeAll, describe, expect, it } from 'vitest'

import { localClerk } from '@/tests/clerk'
import { migratedDatabase } from '@/tests/database'
import {
  AVAILABILITY,
  command,
  halfMarathon,
  inDays,
  sendCommands,
} from '@/tests/season-plans'

const clerk = await localClerk()
let environment: TestEnvironment

beforeAll(async () => {
  environment = await startTestEnvironment('backend', {
    with: ['api'],
    settings: { clerkJwtKey: clerk.jwtKey, clerkIssuer: clerk.issuer },
  })
  await migratedDatabase(environment)
})

const HOUR = 60 * 60 * 1000
const hoursFromNow = (hours: number) =>
  new Date(Date.now() + hours * HOUR).toISOString()

/** A change made this many hours ago by the phone's own clock, or ahead of now when negative. */
const made = <N extends CommandName>(
  hoursAgo: number,
  name: N,
  payload: CommandPayload<N>
): Command => ({
  ...command(name, payload),
  createdAt: hoursFromNow(-hoursAgo),
})

/** The Athlete with a phone and a tablet, each its own sign-in. */
const athlete = (userId: string) => {
  const from =
    (sessionId: string) =>
    async (commands: readonly Command[], sentAt?: string) =>
      (
        await sendCommands(environment, clerk, userId, commands, {
          sessionId,
          sentAt,
        })
      ).map(({ status }) => status)
  return {
    phone: from(`sess_phone_${userId}`),
    tablet: from(`sess_tablet_${userId}`),
    update: async () => {
      const response = await fetch(
        `${environment.services.api?.url}/v1/updates`,
        {
          headers: {
            Authorization: `Bearer ${await clerk.sessionToken(userId)}`,
          },
        }
      )
      return UpdatePage.parse(await response.json())
    },
  }
}

const hours = (hoursPerWeek: number) => ({ ...AVAILABILITY, hoursPerWeek })

describe('two phones of one Athlete', () => {
  it('keep the newer change when an older one arrives later, and neither is told it failed', async () => {
    const { phone, tablet, update } = athlete('user_late_change')
    const event = halfMarathon()
    await phone([made(9, 'addGoalEvent', event)])

    await tablet([
      made(1, 'setAvailability', hours(8)),
      made(1, 'removeGoalEvent', { id: event.id }),
    ])
    const late = await phone([
      made(2, 'setAvailability', hours(4)),
      made(2, 'changeGoalEvent', { ...event, name: 'Renamed' }),
    ])
    const page = await update()

    expect(late).toEqual(['accepted', 'accepted'])
    expect(page.availability?.hoursPerWeek).toBe(8)
    expect(page.goalEvents).toEqual([])
  })

  it('both keep the Coach Settings they changed, the newer change of one winning', async () => {
    const { phone, tablet, update } = athlete('user_late_settings')

    await tablet([made(1, 'setCoachSettings', { quietFrom: '21:30' })])
    await phone([
      made(2, 'setCoachSettings', {
        quietFrom: '23:00',
        notifyInsights: false,
      }),
    ])

    expect((await update()).coachSettings).toMatchObject({
      quietFrom: '21:30',
      notifyInsights: false,
    })
  })

  it('are not locked out by one whose clock is a day ahead', async () => {
    const { phone, tablet, update } = athlete('user_clock_ahead')

    await tablet([made(-24, 'setAvailability', hours(4))])
    await phone([made(0, 'setAvailability', hours(8))])

    expect((await update()).availability?.hoursPerWeek).toBe(8)
  })

  it('keep the newer change of one whose clock is a day behind', async () => {
    const { phone, tablet, update } = athlete('user_clock_behind')

    await phone([made(2, 'setAvailability', hours(4))])
    await tablet([made(25, 'setAvailability', hours(8))], hoursFromNow(-24))

    expect((await update()).availability?.hoursPerWeek).toBe(8)
  })

  it('keep every change of one phone in its own order, even when its clock is set back in between', async () => {
    const { phone, update } = athlete('user_clock_set_back')

    await phone([
      made(1, 'setAvailability', hours(4)),
      made(25, 'setAvailability', hours(8)),
    ])

    expect((await update()).availability?.hoursPerWeek).toBe(8)
  })
})

describe('time off changed on two phones', () => {
  const injury = () => ({
    id: uuidv7(),
    type: 'injury' as const,
    startsOn: inDays(-2),
    endsOn: inDays(5),
    restriction: 'easy-only' as const,
  })

  it('keeps a stricter injury one phone reported beside what the other made of it later', async () => {
    const { phone, tablet, update } = athlete('user_late_injury')
    const hurt = injury()
    await phone([made(9, 'addInterruption', hurt)])

    await tablet([
      made(1, 'changeInterruption', { ...hurt, endsOn: inDays(3) }),
    ])
    const stricter = made(2, 'changeInterruption', {
      ...hurt,
      restriction: 'no-running',
    })
    await phone([stricter])
    await phone([stricter])
    const { interruptions } = await update()

    expect(
      interruptions
        ?.map(({ endsOn, restriction }) => `${endsOn} ${restriction}`)
        .toSorted()
    ).toEqual([`${inDays(3)} easy-only`, `${inDays(5)} no-running`])
  })

  it('stays when the other phone changed it after it was removed, whichever arrives first', async () => {
    const { phone, tablet, update } = athlete('user_removed_injury')
    const [first, second] = [injury(), injury()]
    await phone([
      made(9, 'addInterruption', first),
      made(9, 'addInterruption', second),
    ])

    await tablet([made(1, 'changeInterruption', { ...first, endsOn: null })])
    const answers = [
      ...(await phone([
        made(2, 'removeInterruption', { id: first.id }),
        made(2, 'removeInterruption', { id: second.id }),
      ])),
      ...(await tablet([
        made(1, 'changeInterruption', { ...second, endsOn: null }),
      ])),
    ]
    const { interruptions } = await update()

    expect(answers).toEqual(['accepted', 'accepted', 'accepted'])
    expect(
      new Map(interruptions?.map(({ id, endsOn }) => [id, endsOn]))
    ).toEqual(
      new Map([
        [first.id, null],
        [second.id, null],
      ])
    )
  })
})
