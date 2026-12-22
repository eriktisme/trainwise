import { startTestEnvironment, type TestEnvironment } from '@evandam93/dev-env'
import { Hono } from 'hono'
import { UpdatePage } from '@repo/contracts'
import { v7 as uuidv7 } from 'uuid'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { setAvailability, signIn } from '@/domain/contexts/athletes'
import {
  type AsAthlete,
  askCoach as coachAnswering,
  claudeClient,
  writeWorkoutReview,
} from '@/domain/contexts/coaching'
import {
  addGoalEvent,
  approveSeasonPlan,
  draftSeasonPlan,
} from '@/domain/contexts/planning'
import { recordActivities } from '@/domain/contexts/training'
import { connect, type Connection } from '@/domain/db/connection'
import { localClerk } from '@/tests/clerk'
import { askCoach, calling } from '@/tests/coach'
import { migratedDatabase } from '@/tests/database'
import {
  addFakeClaude,
  FAKE_GATEWAY_TOKEN,
} from '@/tests/fake-intervals/claude'
import { asOwner } from '@/tests/jobs'
import {
  AVAILABILITY,
  command,
  halfMarathon,
  inDays,
  sendCommands,
  today,
} from '@/tests/season-plans'

const clerk = await localClerk()
const fakeClaude = new Hono()
addFakeClaude(fakeClaude)
let environment: TestEnvironment
let worker: Connection
let ownerUrl: string

beforeAll(async () => {
  environment = await startTestEnvironment('backend', {
    without: ['jobs', 'console'],
    settings: { clerkJwtKey: clerk.jwtKey, clerkIssuer: clerk.issuer },
  })
  const database = await migratedDatabase(environment)
  ownerUrl = database.ownerUrl
  worker = await connect(database.workerUrl)
})

afterAll(async () => {
  await worker.close()
})

const withSeasonPlan = (userId: string) =>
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

// As the phone asks, which keeps Coach turns; `coachTurns: false` asks as a phone from before them.
const updateOf = async (
  userId: string,
  cursor?: string,
  { coachTurns = true } = {}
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

const ask = (
  userId: string,
  text: string,
  ids?: { id?: string; conversationId?: string; coachOff?: boolean }
) => askCoach(environment, clerk, userId, text, ids)

// The first option each Workout offers, for Workouts with one.
const offeredOptions = async (userId: string) => {
  const { workoutOptions = [] } = await updateOf(userId)
  return workoutOptions.flatMap(({ workoutId, options }) =>
    options
      .filter(({ breaks }) => breaks.length === 0)
      .slice(0, 1)
      .map(({ kind, date, swapWith }) => ({ workoutId, kind, date, swapWith }))
  )
}

const offeredOption = async (userId: string) => {
  const [option] = await offeredOptions(userId)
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
      services,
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

  it('drafts a Proposal only through the Training Engine’s checks, and it waits for the Athlete', async () => {
    await withSeasonPlan('user_coach_drafts')
    const option = await offeredOption('user_coach_drafts')

    const offered = await ask(
      'user_coach_drafts',
      calling({ name: 'propose_workout_option', input: option })
    )
    const notOffered = await ask(
      'user_coach_drafts',
      calling({
        name: 'propose_workout_option',
        input: { ...option, date: '2020-01-01' },
      })
    )

    const drafted = offered.events.find((event) => event.type === 'proposal')
    const { proposals = [] } = await updateOf('user_coach_drafts')
    expect(proposals.map(({ id }) => id)).toEqual([
      drafted?.type === 'proposal' ? drafted.proposalId : 'none',
    ])
    expect(JSON.parse(notOffered.answer)).toEqual({
      drafted: false,
      reason: 'option not offered',
    })
  })

  it('drafts one Proposal for each change, however often the Coach proposes it in a turn', async () => {
    await withSeasonPlan('user_coach_twice')
    const [option, other] = await offeredOptions('user_coach_twice')
    if (option === undefined || other === undefined)
      throw new Error('Two Workout Options are needed.')
    const proposing = { name: 'propose_workout_option', input: option }
    const proposingOther = { name: 'propose_workout_option', input: other }

    const asked = await ask(
      'user_coach_twice',
      calling(proposing, proposingOther, proposing)
    )

    const { proposals = [] } = await updateOf('user_coach_twice')
    expect(asked.events.at(-1)).toEqual({ type: 'done', outcome: 'answered' })
    expect(proposals).toHaveLength(2)
  })

  it('drafts one Proposal when a turn whose request died is taken over and drafts again', async () => {
    await withSeasonPlan('user_coach_restarted')
    const option = await offeredOption('user_coach_restarted')
    const id = uuidv7()
    const proposing = calling({ name: 'propose_workout_option', input: option })
    await ask('user_coach_restarted', proposing, { id })
    // As if its request died after drafting, past the 10 minutes another may take it over.
    await asOwner(
      ownerUrl,
      `update coaching.turns set outcome = null, settled_seq = null, started_at = now() - interval '11 minutes' where id = $1`,
      [id]
    )

    const retaken = await ask('user_coach_restarted', proposing, { id })

    const { proposals = [] } = await updateOf('user_coach_restarted')
    expect(retaken.events.at(-1)).toEqual({ type: 'done', outcome: 'answered' })
    expect(proposals).toHaveLength(1)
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

  it('drafts a Pain Report that changes nothing until the Athlete confirms it with a tap', async () => {
    await withSeasonPlan('user_coach_pain')
    const id = uuidv7()
    const pain = { area: 'knee', severity: 'severe', changesMovement: true }

    const asked = await ask(
      'user_coach_pain',
      calling({ name: 'report_pain', input: pain }),
      { id }
    )
    const drafted = asked.events.find((event) => event.type === 'pain')
    if (drafted?.type !== 'pain')
      throw new Error('The Coach drafted no Pain Report')
    const { draft } = drafted
    const before = await updateOf('user_coach_pain')

    expect(draft).toMatchObject(pain)
    expect(before.painReports ?? []).toEqual([])
    expect(before.proposals ?? []).toEqual([])
    expect(before.coachTurns).toMatchObject([{ id, painDrafts: [draft] }])

    await sendCommands(environment, clerk, 'user_coach_pain', [
      command('reportPain', draft),
    ])
    const after = await updateOf('user_coach_pain')

    expect(after.painReports?.map((report) => report.id)).toEqual([draft.id])
    expect(after.proposals).toHaveLength(1)
  })

  it('drafts time off that is added only once the Athlete taps, and never a Sport they do not train', async () => {
    await withSeasonPlan('user_coach_time_off')
    await sendCommands(environment, clerk, 'user_coach_time_off', [
      command('chooseSports', {
        sports: ['running', 'strength'],
        strengthFocus: 'lower body',
      }),
    ])
    const id = uuidv7()
    const gear = {
      type: 'gear',
      startsOn: today(),
      // A week out, so it is not over wherever today already is.
      endsOn: new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10),
      stillPossible: ['running'],
    }

    const asked = await ask(
      'user_coach_time_off',
      calling({ name: 'draft_time_off', input: gear }),
      { id }
    )
    const drafted = asked.events.find((event) => event.type === 'timeOff')
    if (drafted?.type !== 'timeOff')
      throw new Error('The Coach drafted no time off')
    const { draft } = drafted
    const before = await updateOf('user_coach_time_off')

    expect(draft).toMatchObject(gear)
    expect(before.interruptions).toEqual([])
    expect(before.coachTurns).toMatchObject([{ id, timeOffDrafts: [draft] }])

    const cycling = await ask(
      'user_coach_time_off',
      calling({
        name: 'draft_time_off',
        input: { ...gear, stillPossible: ['cycling'] },
      })
    )
    expect(cycling.events.some((event) => event.type === 'timeOff')).toBe(false)
  })
})
