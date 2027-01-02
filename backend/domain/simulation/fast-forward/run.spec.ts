import { beforeAll, describe, expect, it } from 'vitest'

import { ROSTER, syntheticAthlete, type SyntheticAthlete } from '../roster'
import { checkSeason } from './checks'
import { addDays, mondayOf } from './clock'
import { POLICIES } from './policy'
import { renderSeason } from './report'
import { fastForward, type Simulation } from './run'

const WEEKS = 24

const CHANGED = new Set([
  'eased-for-readiness',
  'shortened-for-readiness',
  'swapped-for-readiness',
  'rescheduled',
])

const seasons = new Map<
  SyntheticAthlete['key'],
  { readonly run: Simulation; readonly ms: number }
>()

const BUDGET_MS = 10_000

// CPU time, not time passed: CI shares its cores with other tests, which once stretched a 3 s season past 10 s.
const cpuMsOf = async <T>(work: () => Promise<T>) => {
  const started = process.cpuUsage()
  const result = await work()
  const { user, system } = process.cpuUsage(started)
  return { result, ms: (user + system) / 1000 }
}

beforeAll(async () => {
  for (const athlete of ROSTER) {
    const { result: run, ms } = await cpuMsOf(() =>
      fastForward(athlete, { seed: '1', weeks: WEEKS })
    )
    seasons.set(athlete.key, { run, ms })
    process.stdout.write(
      `${athlete.key}'s season: ${(ms / 1000).toFixed(1)} s of CPU of its ${BUDGET_MS / 1000} s budget.\n`
    )
  }
}, 120_000)

const seasonOf = (key: SyntheticAthlete['key']) => {
  const season = seasons.get(key)
  if (season === undefined) throw new Error(`No season for ${key}.`)
  return season
}

describe('a fast-forwarded season', () => {
  it.each(ROSTER.map(({ key }) => key))(
    'takes %s through 24 weeks to their first Goal Event and on to their last, racing each, in under 10 seconds of CPU',
    (key) => {
      const { run, ms } = seasonOf(key)
      const raced = run.observations.flatMap((each) =>
        each.kind === 'workout' &&
        each.workout.kind === 'goal-event' &&
        each.done !== null
          ? [`${each.workout.goalEventId} ${each.day}`]
          : []
      )

      expect(ms).toBeLessThan(BUDGET_MS)
      expect(raced.toSorted()).toEqual(
        run.goalEvents.map(({ id, date }) => `${id} ${date}`).toSorted()
      )
    }
  )

  it.each(ROSTER.map(({ key }) => key))(
    'answers what %s missed or how they woke, so the plan follows what they did',
    (key) => {
      const { observations } = seasonOf(key).run

      expect(
        observations.filter(
          (each) =>
            each.kind === 'skipped' ||
            (each.kind === 'answer' && each.outcome === 'accepted')
        ).length
      ).toBeGreaterThan(0)
    }
  )

  it.each(ROSTER.map(({ key }) => key))(
    'never marks missed a Workout %s did, on their own day in their own time zone',
    (key) => {
      const { observations } = seasonOf(key).run
      const done = new Set(
        observations.flatMap((each) =>
          each.kind === 'workout' && each.done !== null ? [each.workoutId] : []
        )
      )
      const missed = observations.flatMap((each) =>
        each.kind === 'missed' && each.missed ? [each.workoutId] : []
      )

      expect(missed.filter((each) => done.has(each))).toEqual([])
    }
  )

  it('keeps every coaching rule in every season', () => {
    const broken = Object.fromEntries(
      ROSTER.map(({ key }) => [
        key,
        checkSeason(seasonOf(key).run).rules.flatMap(({ rule, breaches }) =>
          breaches.length === 0 ? [] : [rule]
        ),
      ])
    )

    expect(broken).toEqual({
      'two-event': [],
      novice: [],
      'time-crunched': [],
      rising: [],
    })
  }, 30_000)

  it("judges each of time-crunched's whole Weeks once, the Monday after it, on the load it did, and keeps some", () => {
    const { observations } = seasonOf('time-crunched').run
    const judged = observations.flatMap((each) =>
      each.kind === 'kept week' ? [each] : []
    )
    const last = observations.findLast((each) => each.kind === 'week')
    // The season's last Week ends on its last day, so it never closes within it.
    const weeks = observations.flatMap((each) =>
      each.kind === 'week' &&
      each !== last &&
      each.endsOn === addDays(each.startsOn, 6)
        ? [each]
        : []
    )

    expect(
      judged.map(({ day, week }) => [day, week.weekOf, week.doneLoad])
    ).toEqual(
      weeks.map(({ startsOn, done }) => [addDays(startsOn, 7), startsOn, done])
    )
    expect(new Set(judged.map(({ week }) => week.kept))).toEqual(
      new Set([true, false])
    )
  })

  it("proposes rising's running Threshold from its 10 km and the threshold runs after it, and no one else's", async () => {
    // Build has a threshold run only every other Week, so luck decides whether three show the move; this seed's do.
    const rising = await fastForward(syntheticAthlete('rising'), {
      seed: '2',
      weeks: WEEKS,
    })
    const runOf = (key: SyntheticAthlete['key']) =>
      key === 'rising' ? rising : seasonOf(key).run
    // Base's tempo runs never reach threshold heart rate; the race and Build's threshold runs do.
    const running = ROSTER.map(({ key }) => ({
      key,
      proposals: runOf(key).observations.flatMap((each) =>
        each.kind === 'threshold' && each.proposal.sport === 'running'
          ? [each.proposal]
          : []
      ),
    }))
    const tenK = rising.goalEvents.find(
      ({ distanceMeters }) => distanceMeters === 10_000
    )

    expect(
      Object.fromEntries(
        running.map(({ key, proposals }) => [key, proposals.length])
      )
    ).toEqual({ 'two-event': 0, novice: 0, 'time-crunched': 0, rising: 1 })
    expect(
      running
        .find(({ key }) => key === 'rising')
        ?.proposals[0]?.evidence.some(({ on }) => on === tenK?.date)
    ).toBe(true)
  }, 30_000)

  it('never proposes a slower running Threshold from heart rate drifting through long runs and a race, with training after a half marathon', async () => {
    const novice = syntheticAthlete('novice')
    const last = Math.max(...novice.goalEvents.map(({ inDays }) => inDays))
    const half = novice.goalEvents.find(
      ({ distanceMeters }) => distanceMeters === 21_097
    )
    if (half === undefined) throw new Error('The novice races a half.')
    const run = await fastForward(
      {
        ...novice,
        goalEvents: [
          ...novice.goalEvents,
          {
            ...half,
            name: 'Autumn 10 km',
            inDays: last + 70,
            distanceMeters: 10_000,
            minimumTarget: { kind: 'finish' },
            stretchTarget: null,
          },
        ],
      },
      { seed: '1', weeks: WEEKS }
    )
    const slower = run.observations.filter(
      (each) =>
        each.kind === 'threshold' &&
        each.proposal.sport === 'running' &&
        each.proposal.current !== null &&
        each.proposal.likely < each.proposal.current
    )

    expect(slower).toEqual([])
  }, 30_000)

  it.each(ROSTER.map(({ key }) => key))(
    "counts each of %s's races in the load done in the Week it was raced",
    (key) => {
      const { observations } = seasonOf(key).run
      const weeks = observations.flatMap((week) =>
        week.kind === 'week' &&
        observations.some(
          (each) =>
            each.kind === 'workout' &&
            each.workout.kind === 'goal-event' &&
            each.day >= week.startsOn &&
            each.day <= week.endsOn
        )
          ? [week]
          : []
      )

      expect(weeks).not.toEqual([])
      for (const week of weeks)
        expect(week.done).toBe(
          observations.reduce(
            (sum, each) =>
              each.kind === 'workout' &&
              each.done !== null &&
              each.day >= week.startsOn &&
              each.day <= week.endsOn
                ? sum + each.done.trainingLoad
                : sum,
            0
          )
        )
    }
  )

  it('gives the same report for the same seed, byte for byte, and another for another seed', async () => {
    const rising = syntheticAthlete('rising')
    const again = await fastForward(rising, { seed: '1', weeks: WEEKS })
    const other = await fastForward(rising, { seed: '2', weeks: WEEKS })

    expect(renderSeason(again)).toBe(renderSeason(seasonOf('rising').run))
    expect(renderSeason(other)).not.toBe(renderSeason(again))
  }, 30_000)

  it('changes no Workout when the policy declines every Proposal', async () => {
    const declining = await fastForward(syntheticAthlete('rising'), {
      seed: '1',
      weeks: WEEKS,
      policy: POLICIES['decline-all'],
    })
    // A Workout a Proposal changed says so in its reasons.
    const changed = ({ observations }: Simulation) =>
      observations.filter(
        (each) =>
          each.kind === 'workout' &&
          each.workout.reasons.some(({ code }) => CHANGED.has(code))
      ).length

    expect(changed(seasonOf('rising').run)).toBeGreaterThan(0)
    expect(changed(declining)).toBe(0)
  }, 30_000)

  it('keeps every rule when a Draft waits four weeks, refused for one made that day where it no longer fits', async () => {
    // A season where the rhythm of the Weeks lived, not planned, decides whether it fits.
    const late = await fastForward(syntheticAthlete('two-event'), {
      seed: '2',
      weeks: WEEKS,
      policy: POLICIES['approve-late'],
    })
    const answers = late.observations.flatMap((o) =>
      o.kind === 'season plan'
        ? [{ day: o.day, answer: o.answer, from: o.version.plan.startsOn }]
        : []
    )

    expect(answers.slice(-2)).toEqual([
      { day: '2027-04-11', answer: 'refused', from: '2027-03-14' },
      { day: '2027-04-11', answer: 'approved', from: '2027-04-11' },
    ])
    expect(checkSeason(late).rules.flatMap(({ breaches }) => breaches)).toEqual(
      []
    )
  }, 30_000)

  it('raises each kind of Insight in the seasons that show it, and nowhere else', async () => {
    const kinds = (run: Simulation) => [
      ...new Set(
        run.observations.flatMap((o) =>
          o.kind === 'insight' && o.change === 'raised' ? [o.insight.kind] : []
        )
      ),
    ]
    // A block done ever longer than planned, through the lighter Week, so Fatigue rises four Weeks in a row.
    const longer: Readonly<Record<string, number>> = {
      '2027-02-01': 1.2,
      '2027-02-08': 1.4,
      '2027-02-15': 1.6,
      '2027-02-22': 2.4,
    }
    const harder = await fastForward(syntheticAthlete('two-event'), {
      seed: '1',
      weeks: WEEKS,
      eventsOn: (day) => {
        const share = longer[mondayOf(day)]
        return share === undefined
          ? []
          : [{ label: `${share} times as long`, apply: (d) => d.longer(share) }]
      },
    })
    const insightRules = (run: Simulation) =>
      checkSeason(run).rules.filter(({ rule }) => rule.startsWith('insights'))

    expect(
      Object.fromEntries(
        ROSTER.map(({ key }) => [key, kinds(seasonOf(key).run).toSorted()])
      )
    ).toEqual({
      'two-event': ['milestone-reached', 'new-best', 'phase-completed'],
      novice: ['milestone-reached', 'phase-completed'],
      'time-crunched': [
        'low-readiness-mornings',
        'milestone-reached',
        'missed-workouts-pattern',
        'new-best',
        'phase-completed',
      ],
      rising: [
        'forecast-drifting',
        'forecast-reached-target',
        'milestone-reached',
        'new-best',
        'phase-completed',
        'threshold-moved',
        'threshold-up',
      ],
    })
    expect(kinds(harder)).toContain('fatigue-rising')
    for (const { breaches } of insightRules(harder))
      expect(breaches).toEqual([])
  }, 30_000)
})
