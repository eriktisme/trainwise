import { describe, expect, it } from 'vitest'

import type { ForecastRow } from '@/forecast/rows'
import type { GoalEventRow } from '@/goal-events/rows'
import type { InsightRow } from '@/insights/rows'
import type { ProposalRow } from '@/plan/proposals'

import { homeRace, learnedOf, raceRecapView, verdictOf } from './recap'
import type { RaceInputs, RaceRow } from './rows'

const TODAY = '2026-12-14'

const half: GoalEventRow = {
  id: 'g-half',
  name: 'City Half Marathon',
  date: '2026-12-13',
  sport: 'running',
  distanceMeters: 21_097,
  climbingMeters: null,
  courseType: null,
  priority: 'A',
  minimumTargetSeconds: 6300,
  stretchTargetSeconds: 6000,
}

// 1:43:12 against a Forecast of 1 h 41 to 1 h 45.
const inside: RaceRow = {
  goalEventId: half.id,
  resultSeconds: 6192,
  forecast: { fastestSeconds: 6060, likelySeconds: 6180, slowestSeconds: 6300 },
}
const slower: RaceRow = { ...inside, resultSeconds: 6570 }

const forecast = (over: Partial<ForecastRow>): ForecastRow => ({
  goalEventId: 'g-next',
  day: TODAY,
  confidence: 'medium',
  today: { fastestSeconds: 2460, likelySeconds: 2520, slowestSeconds: 2580 },
  onTheDay: null,
  targets: [],
  factors: [{ code: 'races', params: { races: 1, faster: 0.01 } }],
  gaps: [],
  improvements: [],
  history: [],
  phase: null,
  judgement: null,
  ...over,
})

const recovery = (answer: ProposalRow['answer'] = null): ProposalRow => ({
  id: 'p-recovery',
  seasonPlanId: 'v-1',
  draftedAt: new Date(2026, 11, 13, 20),
  reasons: [
    {
      code: 'race-recovery',
      params: {
        goalEvent: half.id,
        sport: 'running',
        minutes: 103,
        shortUntil: '2026-12-17',
        until: '2026-12-20',
        noRunningUntil: '2026-12-17',
      },
    },
  ],
  changes: [],
  exerciseLists: [],
  steps: [],
  targets: [],
  workoutReasons: null,
  answer,
})

const insight = (kind: string, raisedOn = TODAY): InsightRow => ({
  id: `i-${kind}`,
  kind,
  reason: { code: kind, params: { goalEvent: half.id } },
  suggests: null,
  raisedOn,
  win: false,
  notifies: true,
})

const inputs = (over: Partial<RaceInputs> = {}): RaceInputs => ({
  races: [inside],
  goalEvents: [half],
  insights: [insight('race-recap', '2026-12-13')],
  proposals: [recovery()],
  forecasts: [],
  ...over,
})

describe('how the race went', () => {
  it('says a result inside the Forecast and under the Target is both', () => {
    const verdict = verdictOf(inside, half)

    expect(verdict).toMatch(/^Inside your Forecast/)
    expect(verdict).toContain('under your 1 h 45 Target')
  })

  it('says a slower race plainly, with its range, and that it does not undo the training', () => {
    const verdict = verdictOf(slower, half)

    expect(verdict).toContain('Slower than your Forecast of 1 h 41 to 1 h 45')
    expect(verdict).toContain('does not undo the training')
    expect(verdict).not.toContain('under your')
  })

  it('never says a race slower than its Forecast missed a Target it still met', () => {
    expect(verdictOf(slower, { ...half, minimumTargetSeconds: 6600 })).toMatch(
      /still under your 1 h 50 Target\.$/
    )
  })
})

describe('what the Forecast takes from it', () => {
  it('names the later Forecast that counts the race, with its range today', () => {
    const learned = learnedOf(inside, half, {
      name: 'Spring 10 km',
      forecast: forecast({}),
    })

    expect(learned).toContain('Spring 10 km')
    expect(learned).toMatch(/41 to 43\smin/)
  })

  it('claims nothing for a later Forecast worked out after the race that does not count it', () => {
    expect(
      learnedOf(inside, half, {
        name: 'Spring 10 km',
        forecast: forecast({ factors: [] }),
      })
    ).toBeUndefined()
  })

  it('says one slower race moves a Forecast only so far', () => {
    expect(learnedOf(slower, half, undefined)).toContain('5% at most')
    expect(learnedOf(inside, half, undefined)).not.toContain('5% at most')
  })
})

describe('the recovery on the recap', () => {
  it('counts the easy days from the race and says when running and hard training come back', () => {
    const shown = raceRecapView(inputs(), half.id, TODAY)?.recovery

    expect(shown?.title).toMatch(/^7 easy days/)
    expect(shown?.body).toContain('Friday 18')
    expect(shown?.body).toContain('Monday 21')
    expect(shown?.waiting).toBe(true)
  })

  it('shows nothing once declined', () => {
    expect(
      raceRecapView(
        inputs({ proposals: [recovery('declined')] }),
        half.id,
        TODAY
      )?.recovery
    ).toBeUndefined()
  })

  it('asks what is next once its Insight waits', () => {
    expect(
      raceRecapView(
        inputs({ insights: [insight('next-goal-event')] }),
        half.id,
        TODAY
      )?.next
    ).toBe('i-next-goal-event')
  })
})

describe('the race on Home', () => {
  it('leads with what is next once recovery is over', () => {
    expect(
      homeRace(
        inputs({
          insights: [
            insight('race-recap', '2026-12-13'),
            insight('next-goal-event'),
          ],
        }),
        TODAY
      )?.title
    ).toBe('Recovery is done. What is next?')
  })

  it('shows nothing without a race for it', () => {
    expect(homeRace(inputs({ races: [] }), TODAY)).toBeUndefined()
  })
})
