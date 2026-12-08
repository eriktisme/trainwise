import type { PlannedWorkout } from '@repo/contracts'
import { describe, expect, it } from 'vitest'

import {
  formatDuration,
  formatHeartRate,
  formatPaceRange,
  formatPowerRange,
} from '@/format/format'

import { phase, workout } from './fixtures'
import { weeksOf } from './week'
import {
  findWorkout,
  intensityStrip,
  type SharedSteps,
  stepRows,
  stepsOf,
  watchLine,
  whyThisWorkout,
  withoutPowerMeter,
  type WorkoutStep,
} from './workout-detail'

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

  it('tells VoiceOver every step it draws', () => {
    const { spoken } = intensityStrip(stepsOfRun())

    for (const minutes of [15, 6, 2, 10])
      expect(spoken).toContain(formatDuration(minutes * 60))
  })
})

describe('whether it is on the watch', () => {
  it('says strength stays in the app, and nothing for a run until the phone knows its Delivery', () => {
    expect(watchLine(workout('2026-12-15', 'strength', 45))).toBeDefined()
    expect(watchLine(THRESHOLD_RUN)).toBeUndefined()
  })
})

describe('why this workout', () => {
  const weeks = weeksOf([phase('build', '2026-12-14', 3)])
  const second = weeks[1]
  if (second === undefined) throw new Error('No second week.')

  it('says what its Workout Template is for, then where it sits in its Phase', () => {
    const [purpose, place] = whyThisWorkout(THRESHOLD_RUN, second)

    expect(purpose).toBeDefined()
    expect(place).toContain(String(second.number))
  })

  it('says more about a recovery week than a loading one', () => {
    const loading = whyThisWorkout(THRESHOLD_RUN, second)
    const recovery = whyThisWorkout(THRESHOLD_RUN, {
      ...second,
      kind: 'recovery',
    })

    expect(recovery[1]?.length).toBeGreaterThan(loading[1]?.length ?? 0)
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
