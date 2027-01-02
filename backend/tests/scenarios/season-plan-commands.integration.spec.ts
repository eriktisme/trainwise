import { startTestEnvironment, type TestEnvironment } from '@evandam93/dev-env'
import { type Command, UpdatePage } from '@repo/contracts'
import { v7 as uuidv7 } from 'uuid'
import { beforeAll, describe, expect, it } from 'vitest'

import { ENGINE_VERSION, type PlanInput, planSeason } from '@/domain/engine'
import { localClerk } from '@/tests/clerk'
import { migratedDatabase } from '@/tests/database'
import { asOwner } from '@/tests/jobs'
import {
  AVAILABILITY,
  command,
  currentVersionOf,
  inDays,
  seasonPlanVersionsOf,
  sendCommands,
  today,
} from '@/tests/season-plans'
import { onFixedWeekday } from '@/tests/weekdays'

const clerk = await localClerk()
let environment: TestEnvironment
let ownerUrl: string

onFixedWeekday()

beforeAll(async () => {
  environment = await startTestEnvironment('backend', {
    with: ['api'],
    settings: { clerkJwtKey: clerk.jwtKey, clerkIssuer: clerk.issuer },
  })
  ownerUrl = (await migratedDatabase(environment)).ownerUrl
})

const settingUp = () => [
  command('setAvailability', {
    hoursPerWeek: 6,
    preferredDays: [
      { day: 'tuesday', times: ['evening'] },
      { day: 'thursday', times: ['evening'] },
      { day: 'sunday', times: ['morning'] },
    ],
    doubleDays: [],
    gymAccess: true,
  }),
  command('addGoalEvent', {
    id: uuidv7(),
    name: 'Autumn half marathon',
    date: new Date(Date.now() + 120 * 24 * 60 * 60 * 1000)
      .toISOString()
      .slice(0, 10),
    sport: 'running',
    distanceMeters: 21_097,
    priority: 'A',
    minimumTarget: { kind: 'finish' },
    stretchTarget: null,
  }),
]

const draft = (id = uuidv7()) =>
  command('draftSeasonPlan', { id, startsOn: today() })

const approve = (id: string) => command('approveSeasonPlan', { id })

const send = (userId: string, commands: readonly Command[]) =>
  sendCommands(environment, clerk, userId, commands)

const currentOf = (userId: string) => currentVersionOf(ownerUrl, userId)

describe('Season Plan Commands', () => {
  it('draft a Season Plan with its engine version and inputs, which replay to the same plan', async () => {
    const id = uuidv7()

    const answers = await send('user_drafts', [...settingUp(), draft(id)])
    const [stored] = await asOwner(
      ownerUrl,
      'select engine_version, engine_input, plan from planning.season_plan_versions where id = $1',
      [id]
    )
    const input = stored?.engine_input as PlanInput

    expect(answers.map(({ status }) => status)).toEqual([
      'accepted',
      'accepted',
      'accepted',
    ])
    expect(stored?.engine_version).toBe(ENGINE_VERSION)
    expect(input.goalEvents.map(({ name }) => name)).toEqual([
      'Autumn half marathon',
    ])
    expect(input.availability.gymAccess).toBe(true)
    expect(planSeason(input)).toEqual(stored?.plan)
  })

  it('approve the newest Draft, and refuse one made before another was approved', async () => {
    const first = uuidv7()
    const older = uuidv7()
    const newer = uuidv7()

    const answers = await send('user_approves', [
      ...settingUp(),
      draft(first),
      approve(first),
      draft(older),
      draft(newer),
      approve(newer),
      approve(older),
    ])

    expect(answers.slice(2).map(({ status }) => status)).toEqual([
      'accepted',
      'accepted',
      'accepted',
      'accepted',
      'accepted',
      'refused',
    ])
    expect(answers.at(-1)).toMatchObject({
      reason: 'season plan moved on',
      message: expect.any(String),
    })
    expect(await currentOf('user_approves')).toBe(newer)
  })

  it('refuse a Draft made days ago that no longer fits, keeping the one made today in its place', async () => {
    const waited = uuidv7()
    const approving = approve(waited)
    await send('user_waits', [
      ...settingUp(),
      draft(waited),
      // Too little for the Draft, and no jobs Worker runs here to draft again for it.
      command('setAvailability', { ...AVAILABILITY, hoursPerWeek: 1 }),
    ])
    // Aged by hand, since a Draft always starts on a day that is still today somewhere.
    await asOwner(
      ownerUrl,
      `update planning.season_plan_versions
       set engine_input = jsonb_set(engine_input, '{startsOn}', to_jsonb($2::text)) where id = $1`,
      [waited, inDays(-3)]
    )

    const [first] = await send('user_waits', [approving])
    const [again] = await send('user_waits', [approving])
    const fresh = (await seasonPlanVersionsOf(ownerUrl, 'user_waits')).at(-1)

    expect(first).toMatchObject({
      status: 'refused',
      reason: 'draft waited too long',
    })
    expect(again).toEqual(first)
    expect(fresh?.id).not.toBe(waited)
    expect(fresh?.engine_input).toMatchObject({
      availability: { hoursPerWeek: 1 },
    })
    const [answer] = await send('user_waits', [approve(fresh?.id as string)])
    expect(answer).toMatchObject({ status: 'accepted' })
  })

  it('decline a Draft, which no Update offers again, naming what the plan leaves out, and refuse approving it', async () => {
    const first = uuidv7()
    const declined = uuidv7()
    const [availability, race] = settingUp()
    await send('user_declines', [availability!, draft(first), approve(first)])

    const answers = await send('user_declines', [
      race!,
      draft(declined),
      command('declineSeasonPlan', { id: declined }),
      approve(declined),
    ])
    const response = await fetch(
      `${environment.services.api?.url}/v1/updates`,
      {
        headers: {
          Authorization: `Bearer ${await clerk.sessionToken('user_declines')}`,
        },
      }
    )
    const update = UpdatePage.parse(await response.json())

    expect(answers.map(({ status }) => status)).toEqual([
      'accepted',
      'accepted',
      'accepted',
      'refused',
    ])
    expect(answers.at(-1)).toMatchObject({ reason: 'season plan declined' })
    expect(update.seasonPlans?.current?.id).toBe(first)
    expect(update.seasonPlans?.draft).toBeNull()
    expect(update.notPlanned).toMatchObject({
      draftId: declined,
      changes: [{ kind: 'goal-event-added', name: 'Autumn half marathon' }],
    })
    expect(await currentOf('user_declines')).toBe(first)
  })

  it('refuse approving a Season Plan another Athlete drafted, as not found', async () => {
    const theirs = uuidv7()
    await send('user_owner', [...settingUp(), draft(theirs)])

    const [answer] = await send('user_other', [approve(theirs)])

    expect(answer).toMatchObject({
      status: 'refused',
      reason: 'season plan not found',
    })
    expect(await currentOf('user_owner')).toBeUndefined()
  })
})
