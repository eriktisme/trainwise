import type { PlannedReason, PlannedWorkout } from '@repo/contracts'
import { describe, expect, it } from 'vitest'

import {
  formatDuration,
  formatHeartRate,
  formatPaceRange,
  formatPowerRange,
} from '@/format/format'

import { phase, workout } from './fixtures'
import { notSentReason } from './watch'
import { weeksOf } from './week'
import {
  findWorkout,
  intensityStrip,
  steadyLine,
  type SharedSteps,
  stepRows,
  stepsOf,
  watchLine,
  whyInBrief,
  whyLaidOut,
  whyThisWorkout,
  withoutPowerMeter,
  type WorkoutStep,
} from './workout-detail'
import { workoutTitle } from './workout'

// A Version's shared steps and bands, as the API sends them once for all its Workouts.
const VERSION: SharedSteps = {
  steps: [
    { kind: 'warm-up', minutes: 15, intensity: 'endurance' },
    { kind: 'work', minutes: 6, intensity: 'threshold' },
    { kind: 'recovery', minutes: 2, intensity: 'recovery' },
    { kind: 'cool-down', minutes: 10, intensity: 'endurance' },
    { kind: 'steady', intensity: 'endurance' },
    { kind: 'work', minutes: 15, intensity: 'sweet-spot' },
    { kind: 'recovery', minutes: 5, intensity: 'recovery' },
  ],
  targets: [
    {
      sport: 'running',
      intensity: 'endurance',
      zone: 2,
      pace: { low: 330, high: 368 },
      heartRate: { low: 138, high: 152 },
    },
    {
      sport: 'running',
      intensity: 'threshold',
      zone: 4,
      pace: { low: 275, high: 292 },
      heartRate: { low: 162, high: 171 },
    },
    { sport: 'running', intensity: 'recovery', zone: 1 },
    {
      sport: 'cycling',
      intensity: 'endurance',
      zone: 2,
      power: { low: 140, high: 188 },
    },
    {
      sport: 'cycling',
      intensity: 'sweet-spot',
      zone: 3,
      power: { low: 220, high: 235 },
      heartRate: { low: 150, high: 157 },
    },
  ],
}

const THRESHOLD_RUN = workout('2026-12-16', 'running', 57, {
  kind: 'hard',
  template: 'threshold-run',
  intervals: { repeats: 4, minutes: 6 },
  zone: 4,
  steps: [0, 1, 2, 3],
})

const SWEET_SPOT_RIDE = workout('2026-12-17', 'cycling', 85, {
  kind: 'hard',
  template: 'sweet-spot-ride',
  intervals: { repeats: 3, minutes: 15 },
  steps: [0, 5, 6, 3],
})

const stepsOfRun = () => stepsOf(THRESHOLD_RUN, VERSION) ?? []

describe("a Workout's steps, read from its Version", () => {
  it('repeats a set its work step, with one recovery fewer between them', () => {
    expect(
      stepsOfRun().map(({ kind, minutes, repeats }) => [kind, minutes, repeats])
    ).toEqual([
      ['warm-up', 15, 1],
      ['work', 6, 4],
      ['recovery', 2, 3],
      ['cool-down', 10, 1],
    ])
  })

  it("gives a step that is the whole Workout the Workout's minutes", () => {
    const easy = workout('2026-12-18', 'running', 50, { steps: [4] })

    expect(stepsOf(easy, VERSION)?.[0]?.minutes).toBe(50)
  })

  it("takes each step's bands from its Sport's, not another Sport's", () => {
    const [warmUp] = stepsOf(SWEET_SPOT_RIDE, VERSION) ?? []

    expect(warmUp?.power).toEqual({ low: 140, high: 188 })
    expect(warmUp?.pace).toBeUndefined()
  })

  it('has none for a Workout or a Version from an API older than steps', () => {
    const { steps: _, ...older } = THRESHOLD_RUN

    expect(stepsOf(older, VERSION)).toBeUndefined()
    expect(stepsOf(THRESHOLD_RUN, {})).toBeUndefined()
  })
})

describe("a run's steps on screen", () => {
  it('lists every step in order, a set by its repeats and its recovery with no time of its own', () => {
    const rows = stepRows(THRESHOLD_RUN, stepsOfRun())

    expect(rows.map(({ time }) => time)).toEqual([
      formatDuration(15 * 60),
      expect.stringContaining('4'),
      '',
      formatDuration(10 * 60),
    ])
  })

  it('sets each step in pace, with heart rate as the other way to judge it', () => {
    const target = stepRows(THRESHOLD_RUN, stepsOfRun())[1]?.target

    expect(target).toContain(formatPaceRange(275, 292))
    expect(target).toContain(formatHeartRate(171))
  })

  it('goes by feel, with no number, when the Athlete has no Threshold', () => {
    const recovery = stepRows(THRESHOLD_RUN, stepsOfRun())[2]?.target ?? ''

    expect(recovery).not.toBe('')
    expect(recovery).not.toMatch(/km|bpm/)
  })

  it('gives no effort for an intensity a newer engine added', () => {
    const steps: WorkoutStep[] = [
      {
        kind: 'work',
        minutes: 20,
        repeats: 1,
        intensity: 'fartlek',
        zone: null,
      },
    ]

    expect(stepRows(THRESHOLD_RUN, steps)[0]?.target).toBe('')
  })

  it('shows the main set alone, and says no Threshold rather than promising targets, without steps', () => {
    const { steps: _, ...older } = THRESHOLD_RUN
    const noZone: PlannedWorkout = { ...older, zone: null }

    expect(stepRows(older, undefined)).toHaveLength(1)
    expect(stepRows(noZone, undefined)[0]?.target).toMatch(/threshold/)
    expect(stepRows(noZone, undefined)[0]?.target).not.toMatch(/update/)
  })
})

describe("a ride's steps on screen", () => {
  it('sets each step in watts', () => {
    const steps = stepsOf(SWEET_SPOT_RIDE, VERSION)

    expect(stepRows(SWEET_SPOT_RIDE, steps)[1]?.target).toContain(
      formatPowerRange(220, 235)
    )
  })

  it('says how to ride the hardest step without a power meter, by its heart rate, and nothing for a run', () => {
    expect(
      withoutPowerMeter(SWEET_SPOT_RIDE, stepsOf(SWEET_SPOT_RIDE, VERSION))
    ).toContain(formatHeartRate(157))
    expect(withoutPowerMeter(THRESHOLD_RUN, stepsOfRun())).toBeUndefined()
  })
})

describe('the intensity strip', () => {
  it('draws every repeat, with a recovery only between them', () => {
    const { bars } = intensityStrip(stepsOfRun())

    expect(bars.map(({ work }) => (work ? 'W' : '-')).join('')).toBe(
      '-W-W-W-W-'
    )
    expect(bars.map(({ minutes }) => minutes)).toEqual([
      15, 6, 2, 6, 2, 6, 2, 6, 10,
    ])
  })

  it("draws a steady Workout's one step as its main set, not as easy filler", () => {
    const easy = workout('2026-12-18', 'running', 50, { steps: [4] })

    expect(intensityStrip(stepsOf(easy, VERSION) ?? []).bars).toMatchObject([
      { work: true },
    ])
  })

  it('says a steady Workout in words, where its strip would be one flat bar', () => {
    const easy = workout('2026-12-18', 'running', 50, { steps: [4] })

    expect(steadyLine('running', stepsOf(easy, VERSION) ?? [])).toMatch(
      /^Steady the whole way/
    )
    expect(steadyLine('running', stepsOfRun())).toBeUndefined()
  })

  it('tells VoiceOver every step it draws', () => {
    const { spoken } = intensityStrip(stepsOfRun())

    for (const minutes of [15, 6, 2, 10])
      expect(spoken).toContain(formatDuration(minutes * 60))
  })
})

describe('whether it is on the watch', () => {
  const RUN_ID = '0193a1b2-0000-7000-8000-000000000a01'
  const TODAY = '2026-12-15'
  const HERE = { today: TODAY, done: new Set<string>(), connected: true }
  const run = { ...THRESHOLD_RUN, id: RUN_ID, date: TODAY }
  const sent = (status: string, failure: string | null = null) => ({
    workoutId: RUN_ID,
    status,
    failure,
    updatedAt: new Date('2026-12-15T06:52:00Z'),
  })

  it('says a run is on the watch once its Delivery is sent, and on its way before', () => {
    expect(watchLine(run, sent('sent'), HERE)?.tone).toBe('positive')
    expect(watchLine(run, undefined, HERE)?.tone).toBe('muted')
  })

  it('says a run did not reach the watch, and why, once Intervals.icu is lost or disconnected', () => {
    const lost = watchLine(run, sent('sending'), { ...HERE, connected: false })

    expect(lost?.tone).toBe('caution')
    expect(lost?.text).toContain(notSentReason('not connected'))
    // What already reached the watch stays there.
    expect(
      watchLine(run, sent('sent'), { ...HERE, connected: false })?.tone
    ).toBe('positive')
  })

  it('says nothing of a Workout done today, or past', () => {
    expect(
      watchLine(run, sent('sent'), { ...HERE, done: new Set([RUN_ID]) })
    ).toBeUndefined()
    expect(
      watchLine({ ...run, date: '2026-12-14' }, sent('sent'), HERE)
    ).toBeUndefined()
  })

  it('says where a strength Workout stands with Hevy, and why Hevy refused it', () => {
    const strength = workout(TODAY, 'strength', 45)
    expect(watchLine(strength, sent('sent'), HERE)?.text).toBe('In Hevy')
    expect(watchLine(strength, sent('sending'), HERE)?.tone).toBe('muted')
    const refused = watchLine(strength, sent('failed', 'routine limit'), HERE)
    expect(refused?.tone).toBe('caution')
    expect(refused?.text).toContain('4 routines')
  })

  it('says a strength Workout stays in the app, and a run beyond the coming week is not sent yet', () => {
    const strength = workout(TODAY, 'strength', 45)
    expect(watchLine(strength, undefined, HERE)?.tone).toBe('muted')
    expect(
      watchLine({ ...run, date: '2026-12-22' }, undefined, HERE)?.text
    ).not.toBe(watchLine(run, undefined, HERE)?.text)
  })
})

const strengthOf = (template: string) =>
  workout('2026-12-16', 'strength', 45, { template })

describe('why this workout', () => {
  const weeks = weeksOf([phase('build', '2026-12-14', 3)])
  const second = weeks[1]
  if (second === undefined) throw new Error('No second week.')
  const facts = { goalEvents: [], timeOff: [], today: '2026-12-14' }
  // As the engine records them: the Version holds each once, and a Workout names its places.
  const held: PlannedReason[] = [
    {
      code: 'purpose',
      params: { phase: 'build', weekKind: 'loading', week: 2, weeks: 3 },
    },
    { code: 'hard-session', params: { number: 1, of: 1 } },
    { code: 'preferred-day', params: { weekday: 'wednesday' } },
    {
      code: 'intensity',
      params: { intensity: 'threshold', zone: 4, by: 'pace' },
    },
    { code: 'strength-on-hard-day', params: {} },
  ]
  const run = { ...THRESHOLD_RUN, reasons: [0, 1, 2, 3] }

  it('answers what it trains, why on its day and why this hard, led by what its template is for', () => {
    const parts = whyThisWorkout(run, second, held, facts)

    expect(parts.map(({ question }) => question)).toEqual([
      'What it trains',
      'Why Wednesday',
      'Why this hard and this long',
    ])
    expect(parts[0]?.answer).toMatch(
      /^Threshold work.*hard workout.*Week 2 of 3/
    )
  })

  it('names each bodyweight Template and says what it is for, not only that it is strength', () => {
    const unknown = whyThisWorkout(
      strengthOf('a-newer-template'),
      second,
      null,
      facts
    )[0]?.answer
    const templates = [
      'bodyweight-strength',
      'bodyweight-power',
      'bodyweight-maintenance',
    ]

    const titles = templates.map((each) =>
      workoutTitle(strengthOf(each), undefined)
    )
    const purposes = templates.map(
      (each) => whyThisWorkout(strengthOf(each), second, null, facts)[0]?.answer
    )

    expect(new Set([...titles, 'Strength']).size).toBe(4)
    expect(new Set([...purposes, unknown]).size).toBe(4)
  })

  it('says where it sits in its Phase once, and leaves out a question with no reasons', () => {
    const strength = workout('2026-12-16', 'strength', 45, {
      template: 'strength-endurance',
      reasons: [0, 4],
    })

    const parts = whyThisWorkout(strength, second, held, facts)
    const said = parts.map(({ answer }) => answer).join(' ')

    expect(parts).toHaveLength(2)
    expect(said.match(/week 2 of 3/gi)).toHaveLength(1)
  })

  it('says what its template is for and where it sits, without questions, until its reasons arrive', () => {
    for (const parts of [
      whyThisWorkout(run, second, null, facts),
      whyThisWorkout(THRESHOLD_RUN, second, held, facts),
    ]) {
      const [purpose, place] = parts
      expect(purpose?.question).toBeUndefined()
      expect(place?.answer).toContain(String(second.number))
    }
  })

  it('says more about a recovery week than a loading one, until its reasons arrive', () => {
    const loading = whyThisWorkout(THRESHOLD_RUN, second, null, facts)
    const recovery = whyThisWorkout(
      THRESHOLD_RUN,
      { ...second, kind: 'recovery' },
      null,
      facts
    )

    expect(recovery[1]?.answer.length).toBeGreaterThan(
      loading[1]?.answer.length ?? 0
    )
  })
})

describe('why this workout, laid out', () => {
  const first = weeksOf([phase('base', '2026-12-14', 4)])[0]
  if (first === undefined) throw new Error('No first week.')
  const facts = {
    goalEvents: [
      {
        id: 'marathon',
        name: 'Rotterdam Marathon',
        date: '2027-04-11',
        priority: 'A',
      },
    ],
    timeOff: [],
    today: '2026-12-14',
  }
  const held: PlannedReason[] = [
    {
      code: 'purpose',
      params: { phase: 'base', week: 1, weeks: 4, goalEvent: 'marathon' },
    },
    { code: 'preferred-day', params: { weekday: 'tuesday' } },
    { code: 'hard-days-apart', params: { days: 2 } },
    { code: 'week-load', params: { share: 0.85 } },
    { code: 'work-capped', params: { share: 0.15 } },
  ]
  const tempo = { ...THRESHOLD_RUN, date: '2026-12-15' }

  it('shows the Phase, the Goal Event and the Week, and leads each fact with its number', () => {
    const why = whyLaidOut(
      { ...tempo, reasons: [0, 1, 2, 3, 4] },
      first,
      held,
      facts
    )

    expect(why.phase).toEqual({ name: 'Base Phase', week: 1, weeks: 4 })
    expect(why.goal).toMatch(/^Rotterdam Marathon · .* · A race$/)
    expect(why.week.usual).toBe('85% of your usual')
    expect(
      why.week.days.filter(({ marked }) => marked).map(({ date }) => date)
    ).toEqual(['2026-12-15'])
    expect(why.facts.map(({ number }) => number)).toEqual([
      undefined,
      '2 days',
      '15%',
    ])
  })

  it('leaves out what no reason says, and keeps the paragraphs until its reasons arrive', () => {
    const few = whyLaidOut({ ...tempo, reasons: [1] }, first, held, facts)
    const none = whyLaidOut(tempo, first, null, facts)

    expect([few.phase, few.goal, few.week.usual, few.before]).toEqual([
      undefined,
      undefined,
      undefined,
      [],
    ])
    expect(none.before.length).toBeGreaterThan(0)
  })
})

describe('why this workout in a line, on Home', () => {
  const second = weeksOf([phase('build', '2026-12-14', 3)])[1]
  if (second === undefined) throw new Error('No second week.')

  it('says what it trains, whichever part comes first', () => {
    const line = whyInBrief([
      { about: 'day', question: 'Why Wednesday', answer: 'A day you train.' },
      { about: 'trains', question: 'What it trains', answer: 'Threshold.' },
    ])

    expect(line).toBe('Threshold.')
  })

  it('keeps where it sits in its Phase, and why a recovery week is lighter, until its reasons arrive', () => {
    const recovery = { ...second, kind: 'recovery' }
    const parts = whyThisWorkout(THRESHOLD_RUN, recovery, null, {
      goalEvents: [],
      timeOff: [],
      today: '2026-12-14',
    })

    expect(whyInBrief(parts)).toContain(parts[1]?.answer ?? 'a place')
  })
})

describe('finding a Workout', () => {
  const id = '01936f6e-4c3a-7d2b-9a41-5e2f8c1b0a70'

  it('finds it by its ID, with the Week it sits in', () => {
    const phases = [phase('base', '2026-11-30', 2)]
    phases[0]?.weeks[1]?.workouts.push({
      ...THRESHOLD_RUN,
      id,
      date: '2026-12-09',
    })

    expect(findWorkout({ phases }, id)?.week.number).toBe(2)
    expect(findWorkout({ phases }, 'nothing')).toBeUndefined()
  })

  it("gives a strength Workout its exercises from its Version's lists", () => {
    const phases = [phase('base', '2026-11-30', 1)]
    phases[0]?.weeks[0]?.workouts.push(
      workout('2026-12-02', 'strength', 45, { id, exerciseList: 1 })
    )
    const plank = {
      exercise: 'plank',
      sets: 3,
      reps: null,
      seconds: 40,
      eachSide: false,
      restSeconds: 60,
      kilograms: null,
      repsInReserve: null,
    }

    expect(
      findWorkout({ phases, exerciseLists: [[], [plank]] }, id)?.workout
        .exercises
    ).toEqual([plank])
  })
})
