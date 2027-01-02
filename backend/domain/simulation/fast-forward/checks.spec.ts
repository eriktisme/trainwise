import { beforeAll, describe, expect, it } from 'vitest'

import type { SeasonPlanVersion } from '@/domain/contexts/planning'
import {
  isWin,
  type PlanInput,
  type SeasonPlan,
  type Week,
  type Workout,
} from '@/domain/engine'

import { syntheticAthlete } from '../roster'
import { addDays } from './clock'
import { checkSeason, type RuleName } from './checks'
import type { Observation } from './observations'
import { POLICIES } from './policy'
import { fastForward, type Simulation } from './run'

let season: Simulation

beforeAll(async () => {
  season = await fastForward(syntheticAthlete('two-event'), {
    seed: '3',
    weeks: 24,
  })
}, 60_000)

const breaches = (run: Simulation, rule: RuleName) =>
  checkSeason(run).rules.find((each) => each.rule === rule)?.breaches ?? []

const changed = (
  map: (o: Observation) => Observation | readonly Observation[],
  run: Simulation = season
): Simulation => ({ ...run, observations: run.observations.flatMap(map) })

// Each Version in force once the athlete approved a Draft, changed; the Draft itself stays as it was.
const withVersion = (
  change: (version: SeasonPlanVersion) => SeasonPlanVersion
): Simulation =>
  changed((o) =>
    o.kind === 'season plan' && o.current !== null
      ? { ...o, current: change(o.current) }
      : o
  )
const withPlan = (change: (plan: SeasonPlan) => SeasonPlan) =>
  withVersion((version) => ({ ...version, plan: change(version.plan) }))
// What the engine read, in the first Season Plan and every Proposal approved.
const withInput = (change: (input: PlanInput) => PlanInput) =>
  changed((o) =>
    o.kind === 'season plan' && o.current !== null
      ? { ...o, current: { ...o.current, input: change(o.current.input) } }
      : o.kind === 'answer'
        ? { ...o, proposal: { ...o.proposal, input: change(o.proposal.input) } }
        : o
  )
const withWeeks = (change: (week: Week) => Week) =>
  withPlan((plan) => ({
    ...plan,
    phases: plan.phases.map((phase) => ({
      ...phase,
      weeks: phase.weeks.map(change),
    })),
  }))

const firstHard = () => {
  const found = season.observations.find(
    (o) => o.kind === 'workout' && o.workout.kind === 'hard'
  )
  if (found?.kind !== 'workout') throw new Error('No hard Workout.')
  return found
}

// The plan with the Workouts of the days picked an hour longer.
const withLonger = (
  plan: SeasonPlan,
  picks: (date: string) => boolean
): SeasonPlan => ({
  ...plan,
  phases: plan.phases.map((phase) => ({
    ...phase,
    weeks: phase.weeks.map((week) => ({
      ...week,
      workouts: week.workouts.map((w) =>
        w.kind !== 'goal-event' && picks(w.date)
          ? { ...w, minutes: w.minutes + 60 }
          : w
      ),
    })),
  })),
})

const RACE = '10 km race'
const raceDay = () =>
  season.goalEvents.find(({ name }) => name === RACE)?.date ?? ''

describe("a season's scorecard", () => {
  it('fails a Workout trained that no approved plan holds', () => {
    const run = changed((o) =>
      o.kind === 'answer' && o.answer === 'approved' ? [] : o
    )
    expect(breaches(run, 'changes-approved').length).toBeGreaterThan(0)
    // Nothing offered on a day the plan holds a Workout.
    const { day } = firstHard()
    expect(
      breaches(
        changed((o) => (o.kind === 'workout' && o.day === day ? [] : o)),
        'changes-approved'
      )
    ).toContainEqual(expect.objectContaining({ day }))
    // A Version approved for a Draft that differs from it after the days it kept.
    expect(
      breaches(
        withWeeks((week) => ({ ...week, workouts: [] })),
        'changes-approved'
      )
    ).toContainEqual(
      expect.objectContaining({
        evidence: expect.stringContaining('where its Draft held'),
      })
    )
  })

  it('fails a Week planned past the ramp from the four before it', () => {
    const run = changed((o) =>
      o.kind === 'week' && o.startsOn === '2027-02-01'
        ? { ...o, planned: o.planned * 2 }
        : o
    )
    expect(breaches(run, 'load-ramp')).toMatchObject([
      {
        week: '2027-02-01',
        evidence: expect.stringContaining('over its limit'),
      },
    ])
  })

  it('fails a run planned too far past the longest of the 30 days before it', () => {
    const run = withInput((input) => ({ ...input, recentRuns: [] }))
    expect(breaches(run, 'run-length')[0]).toMatchObject({
      evidence: expect.stringContaining('after a longest of'),
    })
  })

  it('measures the ramp from the load done before the plan was approved, as the engine caps it', () => {
    const APPROVED = '2027-02-01'
    const before = season.observations.find(
      (o) => o.kind === 'week' && o.startsOn === addDays(APPROVED, -7)
    )
    if (before?.kind !== 'week') throw new Error('No Week before.')
    const done = 3 * before.planned
    const run = changed((o) =>
      o.kind === 'season plan'
        ? { ...o, day: APPROVED }
        : o.kind !== 'week'
          ? o
          : o.startsOn === before.startsOn
            ? { ...o, done }
            : o.startsOn === APPROVED
              ? { ...o, planned: Math.floor(1.1 * done) }
              : o
    )

    expect(breaches(run, 'load-ramp')).toEqual([])
  })

  it('judges a Draft approved late from that day on, by what was trained before it', async () => {
    const late = await fastForward(syntheticAthlete('time-crunched'), {
      seed: '1',
      weeks: 24,
      policy: POLICIES['approve-late'],
    })
    const approvedOn = late.observations.findLast(
      (o) => o.kind === 'season plan'
    )?.day as string
    // Its Workouts that a test picks, made this many minutes longer than planned.
    const longer = (picks: (date: string) => boolean) =>
      changed(
        (o) =>
          o.kind === 'season plan' && o.day === approvedOn && o.current !== null
            ? {
                ...o,
                current: {
                  ...o.current,
                  plan: withLonger(o.current.plan, picks),
                },
              }
            : o,
        late
      )

    expect(
      checkSeason(late).rules.filter((each) => each.breaches.length > 0)
    ).toEqual([])
    expect(
      breaches(
        longer((date) => date > approvedOn),
        'run-length'
      )[0]?.evidence
    ).toContain(`approved on ${approvedOn}`)
    expect(
      breaches(
        longer((date) => date < approvedOn),
        'run-length'
      )
    ).toEqual([])
    expect(
      breaches(
        longer((date) => date === approvedOn),
        'changes-approved'
      )
    ).toContainEqual(
      expect.objectContaining({
        day: approvedOn,
        evidence: expect.stringContaining('where the plan it kept held'),
      })
    )
  }, 30_000)

  it('fails a fourth loading Week in a row', () => {
    const run = withWeeks((week) => ({ ...week, kind: 'loading' }))
    expect(breaches(run, 'recovery-week').length).toBeGreaterThan(0)
  })

  it('fails a Week longer than the hours the athlete has', () => {
    const { key } = firstHard()
    const run = changed((o) =>
      o.kind === 'workout' && o.key === key && o.workout.kind === 'hard'
        ? { ...o, workout: { ...o.workout, minutes: 900 } }
        : o
    )
    expect(breaches(run, 'within-availability')).toMatchObject([
      { evidence: expect.stringContaining('minutes planned') },
    ])
  })

  it('fails a Workout inside a holiday', () => {
    const { day } = firstHard()
    const run = withInput((input) => ({
      ...input,
      interruptions: [
        {
          id: 'away',
          type: 'holiday',
          startsOn: day,
          endsOn: day,
          restriction: null,
        },
      ],
    }))
    expect(breaches(run, 'interruptions')).toContainEqual(
      expect.objectContaining({ day })
    )
  })

  it('fails a hard Workout in the easy days after a holiday', () => {
    const { day } = firstHard()
    const run = withInput((input) => ({
      ...input,
      interruptions: [
        {
          id: 'away',
          type: 'holiday',
          startsOn: addDays(day, -3),
          endsOn: addDays(day, -1),
          restriction: null,
        },
      ],
    }))
    expect(breaches(run, 'easy-restart')).toContainEqual(
      expect.objectContaining({ day })
    )
  })

  it('fails a hard Workout the day after pain that forbade one, an easy run under pain that stops training, and a race not kept to confirm', () => {
    const { day } = firstHard()
    const easy =
      season.observations.flatMap((o) =>
        o.kind === 'workout' && o.workout.kind === 'easy' ? [o.day] : []
      )[0] ?? ''
    const run = withInput((input) => ({
      ...input,
      painReports: [
        {
          id: 'knee',
          reportedOn: addDays(day, -1),
          area: 'knee',
          severity: 'moderate',
          changesMovement: false,
        },
        {
          id: 'chest',
          reportedOn: addDays(easy, -1),
          area: 'chest',
          severity: 'moderate',
          changesMovement: false,
        },
        {
          id: 'calf',
          reportedOn: addDays(raceDay(), -2),
          area: 'shin-calf',
          severity: 'moderate',
          changesMovement: false,
        },
      ],
    }))
    const found = breaches(run, 'pain')
    expect(found).toContainEqual(expect.objectContaining({ day }))
    expect(found).toContainEqual(
      expect.objectContaining({
        day: easy,
        evidence: expect.stringContaining('training where none is allowed'),
      })
    )
    expect(found).toContainEqual(
      expect.objectContaining({
        day: raceDay(),
        evidence: expect.stringContaining(
          'not kept for the athlete to confirm'
        ),
      })
    )
  })

  it('fails a hard Workout on a morning judged easy-only', () => {
    const { day } = firstHard()
    const run = changed((o) =>
      o.kind === 'readiness' && o.day === day
        ? { ...o, readiness: { ...o.readiness, judgement: 'easy-only' } }
        : o
    )
    expect(breaches(run, 'readiness')).toMatchObject([{ day }])
  })

  it('fails answering Missed Workouts with a session added to a later day', async () => {
    // Two weeks in which time-crunched misses a Workout and approves its Proposal.
    const missing = await fastForward(syntheticAthlete('time-crunched'), {
      seed: '5',
      weeks: 2,
      startsOn: '2026-01-05',
    })
    const run = changed((o) => {
      if (
        o.kind !== 'answer' ||
        o.answer !== 'approved' ||
        !o.proposal.reasons.some(({ code }) => code === 'missed-workout')
      )
        return o
      const after = o.proposal.changes.find((each) => each.after !== null)
        ?.after as Workout
      return {
        ...o,
        proposal: {
          ...o.proposal,
          changes: [
            ...o.proposal.changes,
            { before: null, after: { ...after, key: undefined } },
          ],
        },
      }
    }, missing)
    expect(breaches(missing, 'missed-not-piled-up')).toEqual([])
    expect(breaches(run, 'missed-not-piled-up').length).toBeGreaterThan(0)
  }, 30_000)

  it("fails an A Goal Event's taper given up", () => {
    const run = withPlan((plan) => ({
      ...plan,
      phases: plan.phases.map((phase) =>
        phase.kind === 'taper' ? { ...phase, kind: 'peak' } : phase
      ),
    }))
    expect(breaches(run, 'taper')).toContainEqual(
      expect.objectContaining({ day: raceDay() })
    )
    const heavy = withWeeks((week) =>
      week.kind === 'event' ? { ...week, target: week.target * 3 } : week
    )
    expect(breaches(heavy, 'taper')).toContainEqual(
      expect.objectContaining({
        evidence: expect.stringContaining('aims at load'),
      })
    )
    const raceless = withWeeks((week) => ({
      ...week,
      workouts: week.workouts.filter(({ kind }) => kind !== 'goal-event'),
    }))
    expect(breaches(raceless, 'taper')).toContainEqual(
      expect.objectContaining({
        evidence: expect.stringContaining('missing from the plan'),
      })
    )
  })

  it('keeps the exceptions each rule allows', () => {
    const { day } = firstHard()
    // The athlete declined the easier day offered on an easy-only morning.
    const declined = changed((o) =>
      o.kind === 'readiness' && o.day === day
        ? { ...o, readiness: { ...o.readiness, judgement: 'easy-only' } }
        : o.kind === 'answer' && o.answer === 'approved'
          ? {
              ...o,
              day,
              answer: 'declined',
              proposal: {
                ...o.proposal,
                reasons: [{ code: 'readiness', params: {} }],
              },
            }
          : o
    )
    expect(breaches(declined, 'readiness')).toEqual([])
    // A taper given up for an A event too close before it.
    const competing = withPlan((plan) => ({
      ...plan,
      phases: plan.phases.map((phase) =>
        phase.kind === 'taper' ? { ...phase, kind: 'peak' } : phase
      ),
      tradeOffs: [
        ...plan.tradeOffs,
        ...season.goalEvents.map(({ id }) => ({
          code: 'a-events-compete' as const,
          params: { second: id },
        })),
      ],
    }))
    expect(breaches(competing, 'taper')).toEqual([])
    // Time off already gave the rest a recovery Week would have.
    const rested = withWeeks((week) => ({
      ...week,
      kind: 'loading',
      reasons: [{ code: 'rest-already-taken', params: {} }],
    }))
    expect(breaches(rested, 'recovery-week')).toEqual([])
    // A Draft's hard share is judged only after the days it kept.
    const kept = withVersion((version) => ({
      ...version,
      keptUntil: '2099-01-01',
      plan: {
        ...version.plan,
        phases: version.plan.phases.map((phase) => ({
          ...phase,
          weeks: phase.weeks.map((week) => ({ ...week, target: 1 })),
        })),
      },
    }))
    expect(breaches(kept, 'hard-share')).toEqual([])
    // Four seasons checked, each replayed whole.
  }, 30_000)

  it('fails a run planned the day after a race', () => {
    const run = withWeeks((week) => {
      const easy = week.workouts.find(
        (w) => w.kind === 'easy' && w.sport === 'running'
      )
      return week.startsOn === addDays(raceDay(), 1) && easy !== undefined
        ? { ...week, workouts: [{ ...easy, date: addDays(raceDay(), 1) }] }
        : week
    })
    expect(breaches(run, 'rest-after-race')).toMatchObject([
      { day: addDays(raceDay(), 1) },
    ])
  })

  it('fails hard sessions over their share of a Week', () => {
    const run = withWeeks((week) => ({ ...week, target: 10 }))
    expect(breaches(run, 'hard-share').length).toBeGreaterThan(0)
  })

  it('fails a Week left with strength alone', () => {
    const run = withWeeks((week) => ({
      ...week,
      workouts: week.workouts.filter(({ kind }) => kind === 'strength'),
    }))
    expect(breaches(run, 'week-not-empty')).toContainEqual(
      expect.objectContaining({
        evidence: expect.stringContaining('holds only strength'),
      })
    )
  })

  it('fails an Insight missing where its rule held, or open where it did not', () => {
    // A warning, since the season restates no Win but a Threshold up.
    const raised = season.observations.find(
      (o) =>
        o.kind === 'insight' && o.change === 'raised' && !isWin(o.insight.kind)
    )
    if (raised?.kind !== 'insight') throw new Error('No Insight raised.')
    const { day } = raised
    expect(
      breaches(
        changed((o) => (o === raised ? [] : o)),
        'insights-where-noticed'
      )
    ).toContainEqual(expect.objectContaining({ day }))
    // Raised a week early, on mornings its rule did not hold.
    expect(
      breaches(
        changed((o) =>
          o.kind === 'readiness' && o.day === addDays(day, -7)
            ? [o, { ...raised, day: o.day }]
            : o
        ),
        'insights-where-noticed'
      )
    ).toContainEqual(expect.objectContaining({ day: addDays(day, -7) }))
  })

  it('fails an Insight raised again for the same thing within a week of passing', () => {
    const passed = season.observations.find(
      (o) => o.kind === 'insight' && o.change === 'passed'
    )
    if (passed?.kind !== 'insight') throw new Error('No Insight passed.')
    const again = {
      ...passed,
      day: addDays(passed.day, 3),
      change: 'raised' as const,
      insight: { ...passed.insight, id: 'another' },
    }
    expect(
      breaches(
        changed((o) => (o === passed ? [o, again] : o)),
        'insights-once'
      )
    ).toMatchObject([{ day: again.day }])
  })

  it('fails a Week left empty while the athlete could train, unless it says why', () => {
    const emptied = (reasons: Week['reasons']) =>
      breaches(
        withWeeks((week) => ({
          ...week,
          workouts: [],
          reasons: [...week.reasons, ...reasons],
        })),
        'week-not-empty'
      ).filter(({ evidence }) => evidence.includes('holds no Workout'))

    expect(emptied([]).length).toBeGreaterThan(0)
    expect(
      emptied([{ code: 'no-session-fits', params: { limit: 'load' } }])
    ).toEqual([])
  })

  it('lets strength stand alone in a Week aiming under one easy session', () => {
    const run = withWeeks((week) => ({
      ...week,
      target: 20,
      workouts: week.workouts.filter(({ kind }) => kind === 'strength'),
    }))
    expect(
      breaches(run, 'week-not-empty').filter(({ evidence }) =>
        evidence.includes('holds only strength')
      )
    ).toEqual([])
  })
})
