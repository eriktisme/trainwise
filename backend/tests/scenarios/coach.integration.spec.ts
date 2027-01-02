import { startTestEnvironment, type TestEnvironment } from '@evandam93/dev-env'
import { Hono } from 'hono'
import { v7 as uuidv7 } from 'uuid'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { signIn } from '@/domain/contexts/athletes'
import {
  type AsAthlete,
  askCoach as coachAnswering,
  claudeClient,
  writeWorkoutReview,
} from '@/domain/contexts/coaching'
import { recordActivities } from '@/domain/contexts/training'
import { connect, type Connection } from '@/domain/db/connection'
import { localClerk } from '@/tests/clerk'
import {
  approvedSeasonPlan,
  askCoach,
  calling,
  coachUpdateOf,
  offeredOptions,
} from '@/tests/coach'
import { migratedDatabase } from '@/tests/database'
import {
  addFakeClaude,
  FAKE_GATEWAY_TOKEN,
} from '@/tests/fake-intervals/claude'
import { asOwner, waitForRows } from '@/tests/jobs'
import { command, inDays, sendCommands } from '@/tests/season-plans'
import { onFixedWeekday } from '@/tests/weekdays'
import { NO_LAUNCH } from '@/tests/launch'

const clerk = await localClerk()
const fakeClaude = new Hono()
addFakeClaude(fakeClaude)
let environment: TestEnvironment
let worker: Connection
let ownerUrl: string

onFixedWeekday()

beforeAll(async () => {
  environment = await startTestEnvironment('backend', {
    with: ['api', 'intervals'],
    settings: { clerkJwtKey: clerk.jwtKey, clerkIssuer: clerk.issuer },
  })
  const database = await migratedDatabase(environment)
  ownerUrl = database.ownerUrl
  worker = await connect(database.workerUrl)
})

afterAll(async () => {
  await worker.close()
})

const withSeasonPlan = (userId: string) => approvedSeasonPlan(worker, userId)

const updateOf = (
  userId: string,
  cursor?: string,
  options?: { coachTurns?: boolean }
) => coachUpdateOf(environment, clerk, userId, cursor, options)

const ask = (
  userId: string,
  text: string,
  ids?: { id?: string; conversationId?: string; coachOff?: boolean }
) => askCoach(environment, clerk, userId, text, ids)

const offeredOption = async (userId: string) => {
  const [option] = await offeredOptions(environment, clerk, userId)
  if (option === undefined) throw new Error('No Workout Option is offered.')
  return option
}

describe('the Coach', () => {
  it('asks Anthropic nothing until the Athlete turns the Coach on, and nothing once they turn it off', async () => {
    const userId = 'user_coach_consent'
    const turn = (agreed: boolean) =>
      sendCommands(environment, clerk, userId, [
        command('answerConsent', { consent: 'coach', agreed, wording: 1 }),
      ])
    const sent: unknown[] = []
    const claude = claudeClient(
      {
        url: 'http://gateway.test/anthropic',
        gatewayToken: FAKE_GATEWAY_TOKEN,
      },
      async (url, init) => {
        sent.push(url)
        return fakeClaude.request(
          (url as string).replace('http://gateway.test', ''),
          init
        )
      }
    )
    const ignore = () => {}
    const services = {
      claude,
      nearCap: ignore,
      rejected: ignore,
      used: ignore,
      failed: ignore,
    }

    const before = await ask(userId, 'Hello', { coachOff: true })
    await turn(true)
    const on = await ask(userId, 'Hello', { coachOff: true })
    await turn(false)
    const off = await ask(userId, 'Hello', { coachOff: true })
    const review = await writeWorkoutReview(
      (work) => worker.asUser(userId, async (user) => work(await signIn(user))),
      { ...services, launch: NO_LAUNCH },
      { activityId: uuidv7(), again: false }
    )

    expect([before.status, on.status, off.status]).toEqual([403, 200, 403])
    expect(review).toBe('coach off')
    expect(sent).toEqual([])
  })

  it('reads a Workout’s recorded reasons through a tool, and keeps the turn with the tool it called', async () => {
    await withSeasonPlan('user_coach_reads')
    const { workoutId } = await offeredOption('user_coach_reads')
    const id = uuidv7()

    const { status, events, answer } = await ask(
      'user_coach_reads',
      calling({ name: 'workout', input: { workoutId } }),
      { id }
    )

    expect(status).toBe(200)
    expect(events.at(-1)).toEqual({ type: 'done', outcome: 'answered' })
    expect(JSON.parse(answer)).toMatchObject({
      id: workoutId,
      reasons: expect.arrayContaining([
        expect.objectContaining({ code: expect.any(String) }),
      ]),
    })
    const [turn] = await asOwner(
      ownerUrl,
      'select tool_calls, cost_micros from coaching.turns where id = $1',
      [id]
    )
    expect(turn?.tool_calls).toMatchObject([
      { name: 'workout', input: { workoutId } },
    ])
    expect(turn?.cost_micros).toBeGreaterThan(0)
  })

  it('gives the phone, live and in its next Update, no words of an answer that was refused or cut off part-way', async () => {
    const userId = 'user_cut_off'
    await worker.asUser(userId, (user) => signIn(user))

    const refused = await ask(userId, 'stop refusal Run through it, and')
    const cutOff = await ask(userId, 'stop max_tokens Run through it, and')

    expect(refused.events).toEqual([
      { type: 'working' },
      { type: 'done', outcome: 'declined' },
    ])
    expect(cutOff.events).toEqual([
      { type: 'working' },
      { type: 'done', outcome: 'failed' },
    ])
    expect((await updateOf(userId)).coachTurns).toMatchObject([
      { outcome: 'declined', answer: '' },
      { outcome: 'failed', answer: '' },
    ])
  })

  it('cannot read another Athlete’s Workout or turn, whatever its message names', async () => {
    await withSeasonPlan('user_coach_owner')
    await withSeasonPlan('user_coach_other')
    const { workoutId } = await offeredOption('user_coach_owner')
    const id = uuidv7()
    await ask('user_coach_owner', 'What is my long run for?', { id })

    const read = await ask(
      'user_coach_other',
      calling({ name: 'workout', input: { workoutId } })
    )
    const replayed = await ask('user_coach_other', 'Anything', { id })

    expect(JSON.parse(read.answer)).toEqual({
      found: 'no such workout in the approved season plan',
    })
    // Neither its text nor its tools: the ID is taken, and nothing of the turn is told.
    expect(replayed.events.map(({ type }) => type)).toEqual(['working', 'done'])
  })

  it('stops answering only for the Athlete who asked, keeps no answer, and goes on with the Conversation', async () => {
    const userId = 'user_coach_stops'
    const ids = { id: uuidv7(), conversationId: uuidv7() }
    const stopAs = async (by: string) => {
      const response = await fetch(
        `${environment.services.api?.url}/v1/coach/messages/${ids.id}/stop`,
        {
          method: 'POST',
          headers: { Authorization: `Bearer ${await clerk.sessionToken(by)}` },
        }
      )
      return response.json()
    }
    const asked = ask(userId, 'slowly 3000 Why is Tuesday easy?', ids)
    await waitForRows(
      ownerUrl,
      `select 1 from coaching.turns where id = '${ids.id}' and held_micros > 0`,
      (rows) => rows.length === 1
    )

    const byAnother = await stopAs('user_coach_stops_others')
    const byThem = await stopAs(userId)
    const { events } = await asked
    const afterwards = await ask(userId, 'And Wednesday?', {
      conversationId: ids.conversationId,
    })
    const again = await stopAs(userId)

    expect(byAnother).toEqual({ stopped: false })
    expect(byThem).toEqual({ stopped: true })
    expect(events.at(-1)).toEqual({ type: 'done', outcome: 'failed' })
    expect(afterwards.events.at(-1)).toEqual({
      type: 'done',
      outcome: 'answered',
    })
    expect(again).toEqual({ stopped: false })
    expect((await updateOf(userId)).coachTurns).toMatchObject([
      { id: ids.id, outcome: 'failed', stopped: true, answer: '' },
      { outcome: 'answered', stopped: false },
    ])
  })

  it('brings each settled turn to the phone once, in the order it settled, with the Proposal it drafted', async () => {
    await withSeasonPlan('user_coach_history')
    const option = await offeredOption('user_coach_history')
    const conversationId = uuidv7()
    const first = uuidv7()
    const second = uuidv7()
    await ask('user_coach_history', 'What is my long run for?', {
      id: first,
      conversationId,
    })
    const drafting = await ask(
      'user_coach_history',
      calling({ name: 'propose_workout_option', input: option }),
      { id: second, conversationId }
    )

    const before = await updateOf('user_coach_history', undefined, {
      coachTurns: false,
    })
    const page = await updateOf('user_coach_history', before.cursor)
    const next = await updateOf('user_coach_history', page.cursor)

    const drafted = drafting.events.find((event) => event.type === 'proposal')
    expect(page.coachTurns).toMatchObject([
      { id: first, conversationId, outcome: 'answered', proposalIds: [] },
      {
        id: second,
        conversationId,
        outcome: 'answered',
        tools: ['propose_workout_option'],
        proposalIds: [drafted?.type === 'proposal' ? drafted.proposalId : ''],
      },
    ])
    expect(before.coachTurns).toBeUndefined()
    expect(next.coachTurns).toEqual([])
  })

  it('counts one today in a turn’s note and every tool, and each Activity on its own day, for an Athlete whose phone never sent a time zone', async () => {
    const userId = 'user_coach_no_zone'
    await withSeasonPlan(userId)
    // Days from the real clock, at noon in UTC, when the furthest-east day the plan counts in is already the next.
    const now = new Date(`${inDays(9)}T12:00:00Z`)
    const evening = new Date(`${inDays(9)}T20:00:00Z`)
    const asAthlete: AsAthlete = (work) =>
      worker.asUser(userId, async (user) => work(await signIn(user)))
    await asAthlete((athlete) =>
      recordActivities(athlete, [
        {
          id: uuidv7(),
          sport: 'running',
          name: 'Evening run',
          startedAt: evening,
          durationSeconds: 1800,
          distanceMeters: 5000,
          averageHeartRate: null,
          averagePower: null,
          trainingLoad: 40,
        },
        // Started the same evening where the Provider says, though already the next day in UTC.
        {
          id: uuidv7(),
          sport: 'running',
          name: 'Late run',
          startedAt: new Date(`${inDays(10)}T02:00:00Z`),
          startedOn: inDays(9),
          durationSeconds: 1800,
          distanceMeters: 5000,
          averageHeartRate: null,
          averagePower: null,
          trainingLoad: 40,
        },
      ])
    )
    const sent: string[] = []
    const claude = claudeClient(
      {
        url: 'http://gateway.test/anthropic',
        gatewayToken: FAKE_GATEWAY_TOKEN,
      },
      async (url, init) => {
        sent.push(init?.body as string)
        return fakeClaude.request(
          (url as string).replace('http://gateway.test', ''),
          init
        )
      }
    )
    let answer = ''
    const ignore = () => {}

    await coachAnswering(
      asAthlete,
      {
        claude,
        nearCap: ignore,
        rejected: ignore,
        used: ignore,
        failed: ignore,
      },
      {
        id: uuidv7(),
        conversationId: uuidv7(),
        text: calling(
          { name: 'week', input: {} },
          { name: 'condition', input: {} },
          { name: 'activities', input: { from: inDays(9), until: inDays(9) } }
        ),
      },
      (event) => {
        if (event.type === 'text') answer += event.text
      },
      now
    )

    const [week, condition, activities] = answer
      .split('\n')
      .map(
        (line) =>
          JSON.parse(line) as { today?: { date: string } } & Record<
            string,
            unknown
          >
      )
    expect(sent[0]).toContain(`, ${inDays(10)}. AI spend`)
    expect([week?.today?.date, condition?.today?.date]).toEqual([
      inDays(10),
      inDays(10),
    ])
    expect(activities?.activities).toMatchObject([
      { name: 'Evening run' },
      { name: 'Late run' },
    ])
  })

  it('shows a card of the Week it read, the Week the phone has, and keeps it with the turn', async () => {
    await withSeasonPlan('user_coach_card')
    const id = uuidv7()

    const asked = await ask(
      'user_coach_card',
      calling(
        { name: 'week', input: {} },
        { name: 'show_card', input: { card: 'week' } }
      ),
      { id }
    )
    const shown = asked.events.find((event) => event.type === 'card')
    if (shown?.type !== 'card' || shown.card.kind !== 'week')
      throw new Error('The Coach showed no card of the Week')
    const { card } = shown
    const { coachTurns, seasonPlans } = await updateOf('user_coach_card')
    const week = seasonPlans?.current?.phases
      .flatMap(({ weeks }) => weeks)
      .find(({ startsOn }) => startsOn === card.startsOn)

    expect(card.planned).toEqual({
      minutes: week?.minutes,
      trainingLoad: week?.trainingLoad,
    })
    expect(card.workouts.map(({ minutes }) => minutes)).toEqual(
      week?.workouts.map(({ minutes }) => minutes)
    )
    expect(coachTurns).toMatchObject([{ id, card }])
  })

  it('answers a Conversation whose last turn thought under the tools before a deploy', async () => {
    const userId = 'user_coach_deployed'
    const asAthlete: AsAthlete = (work) =>
      worker.asUser(userId, async (user) => work(await signIn(user)))
    const sent: string[] = []
    // Before the deploy the Worker sent one tool fewer, as before #346 added one.
    let deployed = false
    const claude = claudeClient(
      {
        url: 'http://gateway.test/anthropic',
        gatewayToken: FAKE_GATEWAY_TOKEN,
      },
      async (url, init) => {
        const body = JSON.parse(init?.body as string) as { tools: unknown[] }
        const request = JSON.stringify(
          deployed ? body : { ...body, tools: body.tools.slice(0, -1) }
        )
        sent.push(request)
        return fakeClaude.request(
          (url as string).replace('http://gateway.test', ''),
          { ...init, body: request }
        )
      }
    )
    const ignore = () => {}
    const services = {
      claude,
      nearCap: ignore,
      rejected: ignore,
      used: ignore,
      failed: ignore,
    }
    const conversationId = uuidv7()
    const turn = async (text: string) => {
      let answer = ''
      await coachAnswering(
        asAthlete,
        services,
        { id: uuidv7(), conversationId, text },
        (event) => {
          if (event.type === 'text') answer += event.text
        }
      )
      return answer
    }

    const before = await turn('thinking How is my week?')
    deployed = true
    const after = await turn('And tomorrow?')

    expect(before).toBe('You asked: How is my week?')
    // The turn kept from before the deploy, thinking included, is sent again.
    expect(sent.at(-1)).toContain('"type":"thinking"')
    expect(after).toBe('You asked: And tomorrow?')
  })
})
