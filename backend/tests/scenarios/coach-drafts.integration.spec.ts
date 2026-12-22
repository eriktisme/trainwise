import { startTestEnvironment, type TestEnvironment } from '@evandam93/dev-env'
import { v7 as uuidv7 } from 'uuid'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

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
import { asOwner } from '@/tests/jobs'
import { command, sendCommands, today } from '@/tests/season-plans'
import { onFixedWeekday } from '@/tests/weekdays'

const clerk = await localClerk()
let environment: TestEnvironment
let worker: Connection
let ownerUrl: string

onFixedWeekday()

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

const withSeasonPlan = (userId: string) => approvedSeasonPlan(worker, userId)

const updateOf = (userId: string) => coachUpdateOf(environment, clerk, userId)

const ask = (userId: string, text: string, ids?: { id?: string }) =>
  askCoach(environment, clerk, userId, text, ids)

const offeredOption = async (userId: string) => {
  const [option] = await offeredOptions(environment, clerk, userId)
  if (option === undefined) throw new Error('No Workout Option is offered.')
  return option
}

describe('what the Coach drafts', () => {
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
    const [option, other] = await offeredOptions(
      environment,
      clerk,
      'user_coach_twice'
    )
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
