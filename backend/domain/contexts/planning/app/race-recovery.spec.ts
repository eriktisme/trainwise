import { describe, expect, it } from 'vitest'

import { planSeason } from '@/domain/engine'
import { SCENARIOS } from '@/domain/engine/golden/scenarios'

import type { Priority } from '../domain/goal-event'
import type { Proposal, ProposalAnswer } from '../domain/proposal'
import type { RaceRecoveryPorts } from './ports'
import { offerRaceRecovery } from './race-recovery'

import { NO_DECLINES } from '@/tests/declines'

// The novice's half marathon, run in 2:30 on 2027-04-18, which the plan's own Recovery leaves too long.
const novice = SCENARIOS.novice
const RACED = '2027-04-18'

const inMemory = ({
  priority,
  prepares = true,
  current = 'first',
}: { priority?: Priority; prepares?: boolean; current?: string } = {}) => {
  if (novice === undefined) throw new Error('No novice scenario.')
  const proposals: Proposal[] = []
  const answers = new Map<string, ProposalAnswer>()
  const version = (id: string) => ({
    id,
    basedOnId: null,
    engineVersion: '1.27.0',
    input: novice,
    plan: planSeason(novice),
    draftedAt: new Date(0),
  })
  const ports: RaceRecoveryPorts = {
    inputFor: async () => novice,
    now: () => new Date(`${RACED}T18:00:00Z`),
    today: async () => RACED,
    todayDone: async () => true,
    setHoursPerWeek: async () => {},
    takeDayOutOfInterruption: async () => {},
    preparesProposals: async () => prepares,
    races: async () => [
      {
        goalEventId: '0193a5d0-0000-7000-8000-000000000003',
        sport: 'running',
        date: RACED,
        priority: priority ?? 'A',
        durationSeconds: 9_000,
        minimumTarget: { kind: 'finish' },
        stretchTarget: null,
        onTheDay: null,
      },
    ],
    seasonPlans: {
      lock: async () => {},
      ...NO_DECLINES,
      find: async () => version(current),
      current: async () => version(current),
      newest: async () => version(current),
      add: async () => {},
      approve: async () => {},
    },
    proposals: {
      find: async (id) => {
        const found = proposals.find((each) => each.id === id)
        return found === undefined
          ? null
          : { ...found, answer: answers.get(id) ?? null }
      },
      add: async (proposal) => {
        proposals.push({ ...proposal, draftedAt: new Date(0) })
      },
      waiting: async () => proposals,
      answer: async () => {},
    },
  }
  return { ports, proposals, answers }
}

const statuses = async (ports: RaceRecoveryPorts) =>
  (await offerRaceRecovery(ports)).map(({ proposal }) => proposal.status)

describe('offering recovery after a race', () => {
  it('offers it once, again only when it went stale unanswered, and never once declined', async () => {
    const { ports, proposals, answers } = inMemory()

    expect(await statuses(ports)).toEqual(['drafted'])
    expect(await statuses(ports)).toEqual([])
    // An approval made another Version current before the Athlete answered.
    const stale = {
      ...inMemory({ current: 'second' }).ports,
      proposals: ports.proposals,
    }
    expect(await statuses(stale)).toEqual(['drafted'])
    answers.set(proposals.at(-1)?.id ?? '', 'declined')
    expect(
      await statuses({
        ...inMemory({ current: 'third' }).ports,
        proposals: ports.proposals,
      })
    ).toEqual([])
  })

  it('offers none after a C race or while the Athlete turned preparing Proposals off', async () => {
    expect(await statuses(inMemory({ priority: 'C' }).ports)).toEqual([])
    expect(await statuses(inMemory({ prepares: false }).ports)).toEqual([])
  })
})
