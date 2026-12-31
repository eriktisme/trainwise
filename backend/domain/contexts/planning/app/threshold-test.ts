import {
  type EnduranceSport,
  type Judgement,
  placeThresholdTest,
  staleThresholds,
  TEST_EVERY_DAYS,
  type ThresholdsInput,
  type ThresholdTestOffer,
  thresholdTests,
} from '@/domain/engine'

import type { Proposal } from '../domain/proposal'
import { daysBefore } from '../domain/season-plan'
import type { ThresholdAnswer } from '../domain/threshold-proposal'
import { keyedWorkoutsOf } from '../domain/workouts'
import type { EasierDayPorts } from './ports'
import { draftProposal, type ProposalDrafted } from './proposals'
import { inputAt } from './season-plans'
import { todayFor } from '@/domain/platform/time-zone'

export interface ThresholdTestPorts extends EasierDayPorts {
  /** What the Training Engine spots a moved Threshold from, matched Threshold Tests included; null before the Thresholds were first copied. */
  readonly thresholdsInput: (today: string) => Promise<ThresholdsInput | null>
  readonly thresholdAnswers: () => Promise<readonly ThresholdAnswer[]>
  /** The Athlete's time zone, or null while their phone has sent none, in which the day of each earlier offer is counted. */
  readonly timeZone: () => Promise<string | null>
  /** The ID of a test of the Sport offered on the day against that Version. */
  readonly idOf: (
    sport: EnduranceSport,
    versionId: string,
    day: string
  ) => string
}

/** What offering Threshold Tests came to: each Sport's offer, and how many waiting ones it withdrew. */
export interface ThresholdTestsOffered {
  readonly withdrawn: number
  readonly offered: readonly {
    readonly sport: EnduranceSport
    readonly proposal: ProposalDrafted
  }[]
}

const testOf = (proposal: Proposal) =>
  proposal.reasons.find(({ code }) => code === 'threshold-test')?.params

const sportOf = (proposal: Proposal): string | undefined => {
  const params = testOf(proposal)
  return params === undefined ? undefined : String(params.sport)
}

const dayOf = (proposal: Proposal): string => String(testOf(proposal)?.on)

const asChanges = (
  plan: Parameters<typeof keyedWorkoutsOf>[0],
  offer: ThresholdTestOffer
) => {
  const keyOf = new Map(
    keyedWorkoutsOf(plan).map(({ key, workout }) => [workout, key])
  )
  return [{ from: offer.before, to: offer.after }, ...offer.room].map(
    ({ from, to }) => ({ before: keyOf.get(from) ?? null, after: to })
  )
}

const NONE: ThresholdTestsOffered = { withdrawn: 0, offered: [] }

export const offerThresholdTests = async (
  ports: ThresholdTestPorts,
  readiness: Judgement | null
): Promise<ThresholdTestsOffered> => {
  const today = await ports.today()
  const thresholds = await ports.thresholdsInput(today)
  if (thresholds === null) return NONE
  const answered = (await ports.thresholdAnswers()).map(
    ({ sport, evidenceThrough }) => ({ sport, evidenceThrough })
  )
  const stale = new Set<string>(
    staleThresholds({ thresholds, answered }).map(({ sport }) => sport)
  )
  const tests = (
    await ports.proposals.draftedSince(daysBefore(today, TEST_EVERY_DAYS))
  ).filter((proposal) => sportOf(proposal) !== undefined)
  // Most days hold nothing stale and nothing waiting, so they never take the lock.
  if (stale.size === 0 && !tests.some(({ answer }) => answer === null))
    return NONE
  await ports.seasonPlans.lock()
  const current = await ports.seasonPlans.current()
  if (current === null) return NONE
  const withdrawing = tests.filter(
    (proposal) =>
      proposal.answer === null &&
      (!stale.has(sportOf(proposal) ?? '') ||
        proposal.draftedAgainstId !== current.id ||
        dayOf(proposal) <= today)
  )
  for (const proposal of withdrawing)
    await ports.proposals.answer(proposal.id, 'withdrawn', null)
  const withdrawn = withdrawing.length
  if (stale.size === 0 || !(await ports.preparesProposals()))
    return { withdrawn, offered: [] }
  const input = await inputAt(ports, current.input.startsOn)
  if (input === null) return { withdrawn, offered: [] }
  // One left unanswered until its day counts as offered, as a declined one does; one withdrawn before its day does not.
  const standing = tests.filter(
    (proposal) =>
      dayOf(proposal) <= today ||
      (proposal.answer !== 'withdrawn' && !withdrawing.includes(proposal))
  )
  const timeZone = await ports.timeZone()
  const offers = thresholdTests(input, current.plan, {
    thresholds,
    readiness,
    answered,
    offered: standing.map((proposal) => ({
      sport: sportOf(proposal) as EnduranceSport,
      on: todayFor(proposal.draftedAt, timeZone),
    })),
  })
  const offered: {
    sport: EnduranceSport
    proposal: ProposalDrafted
  }[] = []
  for (const offer of offers)
    offered.push({
      sport: offer.sport,
      proposal: await draftProposal(ports, {
        id: ports.idOf(offer.sport, current.id, today),
        changes: asChanges(current.plan, offer),
        reasons: offer.reasons,
      }),
    })
  return { withdrawn, offered }
}

/** Drafts a test of the first Sport with a Threshold, stale or not, for the app's end-to-end flows. */
export const draftTestThresholdTest = async (
  ports: ThresholdTestPorts,
  id: string
): Promise<ProposalDrafted> => {
  await ports.seasonPlans.lock()
  // Sent again, it finds what its first send drafted, whatever the plan is now.
  if ((await ports.proposals.find(id)) !== null) return { status: 'drafted' }
  const current = await ports.seasonPlans.current()
  if (current === null)
    return { status: 'not drafted', reason: 'no season plan' }
  const today = await ports.today()
  const input = await inputAt(ports, current.input.startsOn)
  if (input === null)
    return { status: 'not drafted', reason: 'no availability' }
  for (const held of input.thresholds) {
    const offer = placeThresholdTest(
      input,
      current.plan,
      {
        sport: held.sport,
        measure: held.sport === 'running' ? 'pace' : 'power',
        days: null,
        ...(held.sport === 'cycling' && held.thresholdPower === null
          ? { held: 'none' as const }
          : {}),
      },
      today
    )
    if (offer !== null)
      return draftProposal(ports, {
        id,
        changes: asChanges(current.plan, offer),
        reasons: offer.reasons,
      })
  }
  return { status: 'not drafted', reason: 'no changes' }
}
