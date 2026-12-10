import { describe, expect, it } from 'vitest'

import { THRESHOLDS } from '@/domain/engine/examples'
import type { MeasuredActivity } from '@/domain/engine'

import type { ThresholdAnswer } from '../domain/threshold-proposal'
import { thresholdProposalIdOf } from '../domain/threshold-proposal'
import type { ThresholdProposalPorts } from './ports'
import {
  answerThresholdProposal,
  thresholdProposals,
} from './threshold-proposals'

// Threshold power 250 W, so a best 20 minutes of 300 W shows 285 W.
const ride = (on: string): MeasuredActivity => ({
  id: `ride-${on}`,
  on,
  sport: 'cycling',
  best20MinutePower: 300,
  paceByHeartRate: null,
})

const athlete = (days: readonly string[], today: string) => {
  const answers: ThresholdAnswer[] = []
  const state = { days: [...days], today, offSince: null as string | null }
  const ports: ThresholdProposalPorts = {
    answers: {
      all: async () => answers,
      add: async (proposal, answer) => {
        answers.push({
          proposalId: proposal.id,
          sport: proposal.sport,
          measure: proposal.measure,
          evidenceThrough: proposal.evidence[0]?.on ?? '',
          answer,
        })
      },
    },
    inputFor: async (on) => ({
      today: on,
      thresholds: THRESHOLDS.map((each) => ({ ...each, setOn: null })),
      activities: state.days.map(ride),
    }),
    currentPlan: async () => null,
    today: async () => state.today,
    idOf: (likely) => thresholdProposalIdOf('athlete', likely),
    proposalsOffSince: async () => state.offSince,
  }
  return { ports, state }
}

describe('offering Threshold Proposals', () => {
  it('offers none from new evidence while the Athlete turned off preparing Proposals', async () => {
    const { ports, state } = athlete(['2027-02-10', '2027-02-17'], '2027-02-20')
    state.offSince = '2027-02-20'
    state.days.push('2027-02-24')
    state.today = '2027-03-01'

    expect(await thresholdProposals(ports)).toEqual([])
  })

  it('keeps one already offered after the Athlete turned off preparing Proposals', async () => {
    const { ports, state } = athlete(
      ['2027-02-10', '2027-02-17', '2027-02-24'],
      '2027-03-01'
    )
    const offered = await thresholdProposals(ports)
    state.offSince = '2027-03-01'
    state.days.push('2027-03-01')

    const ids = (proposals: readonly { id: string }[]) =>
      proposals.map(({ id }) => id)
    expect(ids(await thresholdProposals(ports))).toEqual(ids(offered))
  })
})

describe('answering a Threshold Proposal', () => {
  it('is accepted while the training still shows the move, after its oldest evidence aged out', async () => {
    const { ports, state } = athlete(
      ['2027-02-10', '2027-02-17', '2027-02-24', '2027-03-01'],
      '2027-03-01'
    )
    const [offered] = await thresholdProposals(ports)

    state.today = '2027-03-24'

    expect(
      await answerThresholdProposal(ports, offered?.id ?? '', 'approved')
    ).toEqual({ status: 'accepted' })
  })

  it('asks again after a decline only once as many newer days show the move as it took to propose it', async () => {
    const { ports, state } = athlete(
      ['2027-02-10', '2027-02-17', '2027-02-24'],
      '2027-03-10'
    )
    const [offered] = await thresholdProposals(ports)
    await answerThresholdProposal(ports, offered?.id ?? '', 'declined')

    state.days.push('2027-03-01', '2027-03-08')
    const twoNewer = await thresholdProposals(ports)
    state.days.push('2027-03-10')

    expect(twoNewer).toEqual([])
    expect(await thresholdProposals(ports)).toHaveLength(1)
  })
})
