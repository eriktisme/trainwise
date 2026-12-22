import { describe, expect, it } from 'vitest'

import { type PlanInput, planSeason } from '@/domain/engine'
import { input } from '@/domain/engine/examples'
import { SCENARIOS } from '@/domain/engine/golden/scenarios'

import {
  PAIN_AREAS,
  PAIN_SEVERITIES,
  type PainReport,
  proposalIdOf,
} from '../domain/pain'
import type { Proposal, ProposalAnswer } from '../domain/proposal'
import {
  daysBefore,
  RECENT_DAYS,
  type SeasonPlanVersion,
} from '../domain/season-plan'
import { easePainAgain, reportPain } from './pain'
import type { PainPorts } from './ports'

import { NO_DECLINES } from '@/tests/declines'

// A hard run and strength on the Wednesday after the report, as the golden pain cases have.
const twoEvent = SCENARIOS['two-event'] as PlanInput

const inMemory = (approved = true, season = twoEvent) => {
  const first: SeasonPlanVersion = {
    id: 'first',
    basedOnId: null,
    engineVersion: '1.6.0',
    input: season,
    plan: planSeason(season),
    draftedAt: new Date(0),
  }
  const reports: PainReport[] = []
  const proposals: Proposal[] = []
  const answers = new Map<string, ProposalAnswer>()
  let current = first
  // As the adapter reads them: from a day on, by the day each was made.
  const since = (day: string) =>
    reports.filter((each) => each.reportedOn >= day)
  const ports: PainPorts = {
    inputFor: async (startsOn) => ({
      ...season,
      painReports: since(daysBefore(startsOn, RECENT_DAYS)),
    }),
    now: () => new Date('2027-01-05T08:00:00Z'),
    today: async () => '2027-01-05',
    todayDone: async () => false,
    setHoursPerWeek: async () => {},
    takeDayOutOfInterruption: async () => {},
    seasonPlans: {
      lock: async () => {},
      ...NO_DECLINES,
      find: async () => current,
      current: async () => (approved ? current : null),
      newest: async () => current,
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
    painReports: {
      find: async (id) => reports.find((each) => each.id === id) ?? null,
      add: async (report) => {
        reports.push(report)
      },
      since: async (day) => since(day),
    },
  }
  return {
    ports,
    reports,
    proposals,
    answers,
    // A Draft approved, which leaves the plan as it was under another ID.
    approve: (id: string) => {
      current = { ...first, id }
    },
  }
}

const pain = (overrides: Partial<PainReport> = {}): PainReport => ({
  id: 'pain',
  reportedOn: '2027-01-05',
  area: 'knee',
  severity: 'moderate',
  changesMovement: false,
  ...overrides,
})

describe('reporting pain', () => {
  it('offers a checked Proposal easing the coming days for every place and severity, and severe pain says to see a professional', async () => {
    const offered = []
    for (const area of PAIN_AREAS)
      for (const severity of PAIN_SEVERITIES) {
        const { ports, proposals } = inMemory()
        const eased = await reportPain(ports, pain({ area, severity }))
        const codes = proposals[0]?.reasons.map(({ code }) => code) ?? []
        offered.push({
          area,
          severity,
          status: eased.proposal.status,
          professional:
            codes.includes('see-a-professional') === (severity === 'severe'),
        })
      }

    expect(offered.filter((each) => each.status !== 'drafted')).toEqual([])
    expect(
      offered.filter((each) => !each.professional && each.area !== 'chest')
    ).toEqual([])
  })

  it('keeps one report and one Proposal when the same report arrives twice', async () => {
    const { ports, reports, proposals } = inMemory()

    await reportPain(ports, pain())
    const again = await reportPain(ports, pain())

    expect(again.proposal).toEqual({ status: 'drafted' })
    expect(reports).toHaveLength(1)
    expect(proposals.map(({ id }) => id)).toEqual([proposalIdOf('pain')])
  })

  it('keeps the report without a Season Plan to ease, so later plans still honour it', async () => {
    const { ports, reports } = inMemory(false)

    const eased = await reportPain(ports, pain({ severity: 'severe' }))

    expect(eased.proposal).toEqual({ status: 'no season plan' })
    expect(reports).toHaveLength(1)
  })

  it('keeps a report from a phone clock far behind or ahead on a day near today, and still eases', async () => {
    const behind = inMemory()
    const ahead = inMemory()

    const late = await reportPain(
      behind.ports,
      pain({ reportedOn: '2026-10-01' })
    )
    const early = await reportPain(
      ahead.ports,
      pain({ reportedOn: '2027-02-01' })
    )

    expect([late.proposal, early.proposal]).toEqual([
      { status: 'drafted' },
      { status: 'drafted' },
    ])
    expect(
      [...behind.reports, ...ahead.reports].map(({ reportedOn }) => reportedOn)
    ).toEqual(['2027-01-02', '2027-01-05'])
  })

  it('eases nothing for a report from before the days a plan starting later reads', async () => {
    const { ports, reports } = inMemory(true, {
      ...twoEvent,
      startsOn: '2027-03-01',
    })

    const eased = await reportPain(ports, pain())

    expect(eased).toEqual({
      easing: null,
      proposal: { status: 'nothing to ease' },
    })
    expect(reports).toHaveLength(1)
  })

  it("stops a whole Week for severe pain, even where that lowers the next Week's load limit", async () => {
    const { ports } = inMemory(true, { ...input(), recentActivities: [] })

    const eased = await reportPain(ports, pain({ severity: 'severe' }))

    expect(eased.proposal).toEqual({ status: 'drafted' })
  })

  it('offers a report again after a Draft is approved, never once a Proposal for it was declined', async () => {
    const { ports, proposals, answers, approve } = inMemory()
    await reportPain(ports, pain())

    approve('second')
    await easePainAgain(ports)
    answers.set(proposals.at(-1)?.id ?? '', 'declined')
    approve('third')
    await easePainAgain(ports)

    expect(proposals.map(({ draftedAgainstId }) => draftedAgainstId)).toEqual([
      'first',
      'second',
    ])
  })

  it('offers a report kept while there was nothing to ease once a plan has, from at most 7 days ago', async () => {
    const { ports, reports, proposals } = inMemory()
    reports.push(
      pain({ id: 'older', reportedOn: '2026-12-28', severity: 'severe' }),
      pain({ id: 'recent', reportedOn: '2026-12-29', severity: 'severe' })
    )

    await easePainAgain(ports)

    expect(proposals.map(({ id }) => id)).toEqual([proposalIdOf('recent')])
  })
})
