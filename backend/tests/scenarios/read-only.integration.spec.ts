import { startTestEnvironment, type TestEnvironment } from '@evandam93/dev-env'
import { UpdatePage } from '@repo/contracts'
import { v7 as uuidv7 } from 'uuid'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { signIn } from '@/domain/contexts/athletes'
import { workoutsPlannedBetween } from '@/domain/contexts/planning'
import { recordActivities } from '@/domain/contexts/training'
import { connect, type Connection } from '@/domain/db/connection'
import { localClerk } from '@/tests/clerk'
import { approvedSeasonPlan, askCoach } from '@/tests/coach'
import { agreeTo } from '@/tests/consents'
import { migratedDatabase } from '@/tests/database'
import type { SubscriberState } from '@/tests/fake-revenuecat/app'
import { asOwner, runCron, waitForRows } from '@/tests/jobs'
import { atRevenueCat, subscribed } from '@/tests/revenuecat'
import {
  AVAILABILITY,
  busyTimeOff,
  command,
  halfMarathon,
  longRunOn,
  sendCommands,
  today,
} from '@/tests/season-plans'

const NIGHTLY = '30 3 * * *'
// Launch was an hour ago, so whoever signs in here joined after it, unless a test says otherwise.
const LAUNCH_AT = new Date(Date.now() - 60 * 60 * 1000)

const clerk = await localClerk()
let environment: TestEnvironment
let ownerUrl: string
let worker: Connection

beforeAll(async () => {
  environment = await startTestEnvironment('backend', {
    with: ['api', 'jobs', 'intervals', 'revenuecat'],
    settings: {
      clerkJwtKey: clerk.jwtKey,
      clerkIssuer: clerk.issuer,
      launchAt: LAUNCH_AT.toISOString(),
      betaTesters: 'everyone before launch',
    },
  })
  const database = await migratedDatabase(environment)
  ownerUrl = database.ownerUrl
  worker = await connect(database.workerUrl)
})

afterAll(async () => {
  await worker.close()
})

const athleteIdOf = (user: string) =>
  worker.asUser(user, async (scope) => (await signIn(scope)).athleteId)

const subscribe = async (user: string, state: SubscriberState) =>
  subscribed(environment, ownerUrl, await athleteIdOf(user), state)

/** Makes the Athlete one who used TrainWise before launch day, as a beta tester. */
const joinedBeforeLaunch = async (user: string) =>
  asOwner(
    ownerUrl,
    'update athletes.athletes set created_at = $1 where id = $2',
    [new Date(LAUNCH_AT.getTime() - 1).toISOString(), await athleteIdOf(user)]
  )

const get = async (user: string, path: string): Promise<Response> =>
  fetch(`${environment.services.api?.url}${path}`, {
    headers: { Authorization: `Bearer ${await clerk.sessionToken(user)}` },
  })

const turnsOf = async (user: string) =>
  asOwner(
    ownerUrl,
    'select outcome from coaching.turns where athlete_id = $1',
    [await athleteIdOf(user)]
  )

const send = (user: string, ...commands: ReturnType<typeof command>[]) =>
  sendCommands(environment, clerk, user, commands)

/** Today's long run done as planned, so only a rating far from it makes it stand out once the nightly run matches it. */
const ranToday = async (user: string) => {
  const activityId = uuidv7()
  await worker.asUser(user, async (scope) => {
    const athlete = await signIn(scope)
    await agreeTo(athlete, 'coach')
    await longRunOn(athlete, today())
    const [run] = (
      await workoutsPlannedBetween(athlete, today(), today())
    ).flatMap(({ workouts }) => workouts)
    if (run?.seconds == null) throw new Error('No run is planned today.')
    await recordActivities(athlete, [
      {
        id: activityId,
        sport: 'running',
        name: 'Long run',
        startedAt: new Date(`${today()}T07:00:00Z`),
        durationSeconds: run.seconds,
        distanceMeters: null,
        averageHeartRate: null,
        averagePower: null,
        trainingLoad: run.trainingLoad ?? 0,
      },
    ])
  })
  return activityId
}

describe('an Athlete whose subscription ended', () => {
  it('is refused a new answer from the Coach without calling the model, and still reads the earlier one', async () => {
    const user = 'user_lapsed_coach'
    const before = { id: uuidv7(), conversationId: uuidv7() }
    await subscribe(user, 'active')
    await askCoach(environment, clerk, user, 'How was my week?', before)
    await subscribe(user, 'expired')

    const { status } = await askCoach(environment, clerk, user, 'And now?')
    const kept = await askCoach(environment, clerk, user, 'Again', before)

    expect(status).toBe(402)
    expect(kept.events.at(-1)).toEqual({ type: 'done', outcome: 'answered' })
    expect(await turnsOf(user)).toEqual([{ outcome: 'answered' }])
  })

  it('keeps their plan as it is, with a reason, and can still read, export and report pain', async () => {
    const user = 'user_lapsed_plan'
    await approvedSeasonPlan(worker, user)
    await subscribe(user, 'expired')
    const pain = uuidv7()

    const answers = await send(
      user,
      command('draftSeasonPlan', { id: uuidv7(), startsOn: today() }),
      command('addInterruption', busyTimeOff(uuidv7(), 14)),
      command('reportPain', {
        id: pain,
        area: 'knee',
        severity: 'moderate',
        changesMovement: false,
      })
    )
    const page = UpdatePage.parse(await (await get(user, '/v1/updates')).json())
    const exported = await get(user, '/v1/export')

    const refusal = {
      status: 'refused',
      reason: 'subscription ended',
      message: expect.stringContaining('Your subscription has ended'),
    }
    expect(answers).toMatchObject([refusal, refusal, { status: 'accepted' }])
    expect(page.seasonPlans?.current).not.toBeNull()
    expect(page.painReports).toMatchObject([{ id: pain }])
    // Offered nothing they could not accept, though pain drafts a Proposal.
    expect(page.proposals).toEqual([])
    expect(page.workoutOptions).toEqual([])
    expect(exported.status).toBe(200)
  })

  it('gets no Workout Review from the nightly run, while one in a grace period does', async () => {
    const lapsed = 'user_lapsed_night'
    const grace = 'user_grace_night'
    // First, so no review is written before the subscription is known.
    await subscribe(lapsed, 'expired')
    await subscribe(grace, 'in grace period')
    for (const user of [lapsed, grace]) {
      const activityId = await ranToday(user)
      await send(user, command('rateEffort', { activityId, effort: 10 }))
    }

    const athletes = [await athleteIdOf(lapsed), await athleteIdOf(grace)]
    await runCron(environment, NIGHTLY)
    await waitForRows(
      ownerUrl,
      `select 1 from outbox.messages m join outbox.handled_messages h on h.message_id = m.id
       where m.type = 'write workout review' and m.athlete_id in ('${athletes.join("', '")}')`,
      (rows) => rows.length === athletes.length
    )

    expect(await turnsOf(lapsed)).toEqual([])
    expect(await turnsOf(grace)).toEqual([{ outcome: 'answered' }])
  })
})

describe('an Athlete whose access starts again', () => {
  it('has the pain they reported meanwhile reach their plan, also as a beta tester who starts a trial', async () => {
    const lapsed = 'user_back_after_lapse'
    const tester = 'user_back_tester'
    for (const user of [lapsed, tester]) await approvedSeasonPlan(worker, user)
    await subscribe(lapsed, 'expired')
    await joinedBeforeLaunch(tester)
    const athletes = [await athleteIdOf(lapsed), await athleteIdOf(tester)]
    const oneOfThem = `athlete_id in ('${athletes.join("', '")}')`
    const versions = `select athlete_id, count(*)::int as held from planning.season_plan_versions
      where ${oneOfThem} group by athlete_id having count(*) > 1`

    for (const user of [lapsed, tester])
      await send(
        user,
        command('reportPain', {
          id: uuidv7(),
          area: 'knee',
          severity: 'severe',
          changesMovement: true,
        })
      )
    // Spent without a Draft, since their plan stays as it is.
    await waitForRows(
      ownerUrl,
      `select 1 from outbox.messages m join outbox.handled_messages h on h.message_id = m.id
       where m.type = 'season plan inputs changed' and m.${oneOfThem}`,
      (rows) => rows.length === athletes.length
    )
    const meanwhile = await asOwner(ownerUrl, versions, [])
    await subscribe(lapsed, 'active')
    await subscribe(tester, 'trial')
    const since = await waitForRows(
      ownerUrl,
      versions,
      (rows) => rows.length === athletes.length
    )

    // Bought with the app open, which asks for a refresh rather than waiting for the webhook.
    const buyer = 'user_back_refreshes'
    await subscribe(buyer, 'expired')
    const buyerId = await athleteIdOf(buyer)
    await atRevenueCat(environment, buyerId, 'active')
    await fetch(`${environment.services.api?.url}/v1/entitlement/refresh`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${await clerk.sessionToken(buyer)}` },
    })
    await waitForRows(
      ownerUrl,
      `select 1 from outbox.messages where athlete_id = '${buyerId}'
       and type = 'season plan inputs changed' and relayed_at is not null`,
      (rows) => rows.length === 1
    )

    expect(meanwhile).toEqual([])
    expect(since.map(({ held }) => held)).toEqual([2, 2])
  })
})

describe('an Athlete in a grace period', () => {
  it('keeps the Coach and changing their plan', async () => {
    const user = 'user_grace'
    await subscribe(user, 'in grace period')

    const { events } = await askCoach(environment, clerk, user, 'How is it?')
    const [answer] = await send(
      user,
      command('addInterruption', busyTimeOff(uuidv7(), 14))
    )

    expect(events.at(-1)).toEqual({ type: 'done', outcome: 'answered' })
    expect(answer).toMatchObject({ status: 'accepted' })
  })
})

describe('an Athlete who never subscribed', () => {
  const setUp = async (user: string) => {
    const draft = uuidv7()
    const answers = await send(
      user,
      command('setAvailability', AVAILABILITY),
      command('addGoalEvent', halfMarathon()),
      command('draftSeasonPlan', { id: draft, startsOn: today() }),
      command('approveSeasonPlan', { id: draft })
    )
    const page = UpdatePage.parse(await (await get(user, '/v1/updates')).json())
    return { answers, page, drafted: page.seasonPlans?.draft?.id === draft }
  }

  it.each([
    ['joined after launch', 'user_never_subscribed', 'no subscription'],
    ['was a beta tester', 'user_tester_no_plan', 'free time ended'],
  ])(
    'and %s can set up and see their first Season Plan, and neither accept it nor ask the Coach',
    async (_, user, reason) => {
      if (reason === 'free time ended') await joinedBeforeLaunch(user)

      const { answers, drafted } = await setUp(user)
      const asked = await askCoach(environment, clerk, user, 'Is this right?')

      expect(answers).toMatchObject([
        { status: 'accepted' },
        { status: 'accepted' },
        { status: 'accepted' },
        { status: 'refused', reason },
      ])
      expect(drafted).toBe(true)
      expect(asked.status).toBe(402)
      expect(await turnsOf(user)).toEqual([])
    }
  )

  it('keeps the plan they had as a beta tester as it is, and is told their access ended on launch day', async () => {
    const user = 'user_tester_with_plan'
    await approvedSeasonPlan(worker, user)
    await joinedBeforeLaunch(user)

    const { answers, page } = await setUp(user)

    expect(answers.map(({ status }) => status)).toEqual(
      answers.map(() => 'refused')
    )
    expect(page.seasonPlans?.current).not.toBeNull()
    expect(page.entitlement).toMatchObject({
      active: false,
      endsAt: LAUNCH_AT.toISOString(),
    })
  })
})
