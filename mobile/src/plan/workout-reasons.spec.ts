import type { PlannedReason } from '@repo/contracts'
import { describe, expect, it } from 'vitest'

import {
  minutesOf,
  missedLines,
  reasonsOfWorkout,
  weekReasonLines,
  type WorkoutReasonFacts,
  workoutReasonLines,
} from './workout-reasons'

const MARATHON = '0193a5d0-0000-7000-8000-000000000003'

const facts: WorkoutReasonFacts = {
  goalEvents: [{ id: MARATHON, name: 'Autumn marathon', date: '2027-10-10' }],
  timeOff: [],
  today: '2027-03-01',
}

const purpose = (goalEvent: string): PlannedReason => ({
  code: 'purpose',
  params: { phase: 'build', weekKind: 'loading', week: 3, weeks: 8, goalEvent },
})

const around = (days: number): PlannedReason => ({
  code: 'around-goal-event',
  params: { goalEvent: MARATHON, days },
})

const skipped = (why: string, sport: string) =>
  missedLines([{ code: 'skipped', params: { why } }], sport)

describe('why a Workout is in the plan, in words', () => {
  it('answers each question from the reasons its Version holds, and skips one it has no words for', () => {
    const version: PlannedReason[] = [
      {
        code: 'intensity',
        params: { intensity: 'threshold', zone: 4, by: 'pace' },
      },
      { code: 'a-newer-engine-reason', params: {} },
      { code: 'preferred-day', params: { weekday: 'tuesday' } },
      purpose(MARATHON),
    ]

    const lines = workoutReasonLines(
      reasonsOfWorkout({ reasons: [3, 2, 1, 0, 9] }, version),
      facts,
      'running'
    )

    expect(lines.trains).toHaveLength(1)
    expect(lines.day).toHaveLength(1)
    expect(lines.effort).toHaveLength(1)
    expect(lines.trains[0]).toContain('Autumn marathon')
  })

  it('tells the days before a Goal Event from the days after it', () => {
    const { day } = workoutReasonLines(
      [around(-2), around(2)],
      facts,
      'running'
    )

    expect(day[0]).toMatch(/before/)
    expect(day[1]).toMatch(/after/)
  })

  it('still reads once the Goal Event it names was removed, without its ID', () => {
    const gone = '0193a5d0-0000-7000-8000-0000000000ff'

    const { trains } = workoutReasonLines([purpose(gone)], facts, 'running')

    expect(trains).toHaveLength(1)
    expect(trains[0]).not.toContain(gone)
  })

  it('claims a Goal Event only where it is one, and freshness only with a day between', () => {
    const bRace = '0193a5d0-0000-7000-8000-000000000004'
    const { trains } = workoutReasonLines(
      [
        purpose(MARATHON),
        { code: 'goal-event', params: { goalEvent: bRace, priority: 'B' } },
        { code: 'goal-event', params: { goalEvent: MARATHON, priority: 'A' } },
      ],
      facts,
      'running'
    )
    const { effort } = workoutReasonLines(
      [
        { code: 'long-capped', params: { most: 75 } },
        { code: 'long-capped', params: { most: 180, goalEvent: MARATHON } },
      ],
      facts,
      'running'
    )
    const { day } = workoutReasonLines(
      [{ code: 'hard-days-apart', params: { days: 1 } }],
      facts,
      'running'
    )

    expect(trains[0]).not.toMatch(/builds towards/)
    expect(trains[1]).toMatch(/builds towards/)
    expect(effort[0]).not.toMatch(/goal event needs|Autumn marathon/)
    expect(effort[1]).toContain('Autumn marathon')
    expect(day[0]).not.toMatch(/fresh/)
  })

  it('says a run was kept short after a shorter one, or after none in 30 days', () => {
    const [after, none] = [33, 0].map(
      (longest) =>
        workoutReasonLines(
          [{ code: 'run-capped', params: { most: 36, longest } }],
          facts,
          'running'
        ).effort[0]
    )

    expect(after).toMatch(/36 minutes.*longest.*33 minutes/)
    expect(none).toMatch(/36 minutes.*no run/)
  })

  it("names the Workout's own Sport, and says whether its Week is lighter or harder", () => {
    const reasons: PlannedReason[] = [
      { code: 'long-session', params: { share: 0.4 } },
      { code: 'long-day', params: { weekday: 'saturday', wanted: 'saturday' } },
      { code: 'week-load', params: { share: 0.76 } },
      { code: 'week-load', params: { share: 1.07 } },
      { code: 'long-capped', params: { most: 180 } },
    ]

    const ride = workoutReasonLines(reasons, facts, 'cycling')
    const run = workoutReasonLines(reasons, facts, 'running')

    expect([...ride.trains, ...ride.day].join(' ')).toMatch(/ride/)
    expect([...ride.trains, ...ride.day].join(' ')).not.toMatch(/run/)
    expect([...run.trains, ...run.day].join(' ')).toMatch(/run/)
    expect(ride.effort[0]).toMatch(/lighter/)
    expect(ride.effort[1]).toMatch(/harder/)
    // A Goal Event in the other Sport does not lift the cap, so the words name this one.
    expect(ride.effort[2]).toMatch(/cycling goal event/)
    expect(run.effort[2]).toMatch(/running goal event/)
  })

  it('says a long workout trimmed under its least is shorter than usual, naming the least', () => {
    const { trains } = workoutReasonLines(
      [{ code: 'long-session-trimmed', params: { least: 90 } }],
      facts,
      'cycling'
    )

    expect(trains).toHaveLength(1)
    expect(trains[0]).toContain(minutesOf(90))
  })

  it('words every reason a changed Workout carries, from an Option, a Missed Workout, pain or Readiness', () => {
    // One of each the backend sends on a Workout a Proposal changes.
    const sent: PlannedReason[] = [
      { code: 'moved', params: { from: '2027-03-02' } },
      { code: 'swapped', params: { from: '2027-03-02' } },
      { code: 'shortened', params: { from: 90 } },
      { code: 'eased', params: { from: 'threshold-run' } },
      { code: 'builds-back', params: { ceiling: 250 } },
      { code: 'rescheduled', params: { from: '2027-03-02' } },
      { code: 'makes-room', params: { from: 45 } },
      { code: 'recovering', params: { goalEvent: 'g', until: '2027-03-06' } },
      { code: 'confirm-race', params: { pain: 'p', reportedOn: '2027-03-01' } },
      {
        code: 'swapped-for-readiness',
        params: { from: '2027-03-02', judgement: 'go-easier' },
      },
      {
        code: 'eased-for-readiness',
        params: { from: 'threshold-run', judgement: 'easy-only' },
      },
      {
        code: 'shortened-for-readiness',
        params: { from: 90, judgement: 'go-easier' },
      },
    ]

    for (const reason of sent) {
      const { trains, day, effort } = workoutReasonLines(
        [reason],
        facts,
        'running'
      )
      expect([...trains, ...day, ...effort]).toEqual([
        expect.stringMatching(/\S/),
      ])
    }
  })

  it('names pain as pain, never as time off the Athlete did not add', () => {
    const { trains, day, effort } = workoutReasonLines(
      [
        { code: 'easy-restart', params: { pain: 'p', days: 3 } },
        { code: 'cross-training', params: { sport: 'cycling' } },
        {
          code: 'restriction',
          params: { pain: 'p', restriction: 'no-running' },
        },
      ],
      facts,
      'cycling'
    )

    for (const line of [...trains, ...day, ...effort]) {
      expect(line).not.toMatch(/time off/)
      expect(line).toMatch(/pain/)
    }
  })

  it('says a reason once when pain reported twice eases the same days', () => {
    const restart = { code: 'easy-restart', params: { pain: 'p', days: 7 } }
    const { day } = workoutReasonLines(
      [restart, { ...restart, params: { pain: 'q', days: 7 } }],
      facts,
      'running'
    )

    expect(day).toHaveLength(1)
  })

  it('says why a Missed Workout was not made up, whichever way it was skipped', () => {
    expect(skipped('not-made-up', 'running')).toEqual([
      expect.stringMatching(/\S/),
    ])
    expect(skipped('no-room', 'running')).toEqual([expect.stringMatching(/\S/)])
    expect(skipped('not-made-up', 'running')).not.toEqual(
      skipped('no-room', 'running')
    )
    // No room means no easy session of its own Sport is left to swap it into.
    expect(skipped('no-room', 'cycling')[0]).toMatch(/ride/)
    expect(skipped('no-room', 'cycling')[0]).not.toMatch(/run/)
  })
})

const tooShort = (sport: string, minutes: number): PlannedReason => ({
  code: 'long-too-short',
  params: { sport, minutes, least: sport === 'running' ? 50 : 90 },
})

const EASY_RUN = { sport: 'running', kind: 'easy' } as const
const EASY_RIDE = { sport: 'cycling', kind: 'easy' } as const

const timeOffLine = (kind: string) =>
  weekReasonLines({ reasons: [0], workouts: [EASY_RUN] }, [
    { code: 'strength-time-off', params: { interruption: 'x', kind } },
  ])

const strengthLines = (limit: string) =>
  weekReasonLines({ reasons: [0, 1], workouts: [EASY_RUN] }, [
    { code: 'strength-no-room', params: {} },
    { code: 'strength-trimmed', params: { limit } },
  ])

describe('why a Week holds what it does, in words', () => {
  it('says the long session was left out, with the time it had and the least it needs, and skips one it has no words for', () => {
    const version = [
      tooShort('cycling', 70),
      { code: 'ramp-capped', params: { ceiling: 287, busiest: 261 } },
    ]

    const lines = weekReasonLines(
      { reasons: [0, 1, 7], workouts: [EASY_RIDE] },
      version
    )

    expect(lines).toHaveLength(1)
    expect(lines[0]).toContain('long ride')
    expect(lines[0]).toContain(minutesOf(70))
    expect(lines[0]).toContain(minutesOf(90))
  })

  it('says the time goes to easy rides when the Week holds one', () => {
    const [line] = weekReasonLines(
      { reasons: [0], workouts: [EASY_RUN, EASY_RIDE] },
      [tooShort('cycling', 25)]
    )

    expect(line).toContain('easy ride')
  })

  it('never says the time goes to easy rides when the Week holds none', () => {
    // Under 30 min the engine plans no easy ride, and an easy run is not one.
    const [line] = weekReasonLines({ reasons: [0], workouts: [EASY_RUN] }, [
      tooShort('cycling', 25),
    ])

    expect(line).toContain(minutesOf(25))
    expect(line).not.toContain('easy ride')
  })

  it('never says a long session has no minutes as if that were time', () => {
    const [line] = weekReasonLines({ reasons: [0], workouts: [EASY_RUN] }, [
      tooShort('running', 0),
    ])

    expect(line).toContain('long run')
    expect(line).not.toMatch(/\b0\smin/)
  })

  it('says strength was left out, naming the limit that took it out', () => {
    expect(strengthLines('hours')).toHaveLength(2)
    expect(strengthLines('hours')[1]).not.toEqual(strengthLines('load')[1])
  })

  it('names the training strength made way for, and never a Sport the Week does not hold', () => {
    const madeWay = (...workouts: (typeof EASY_RUN | typeof EASY_RIDE)[]) =>
      weekReasonLines({ reasons: [0], workouts }, [
        { code: 'strength-made-way', params: {} },
      ])[0]

    expect(madeWay(EASY_RUN)).toContain('running')
    expect(madeWay(EASY_RUN)).not.toContain('riding')
    expect(madeWay(EASY_RUN, EASY_RIDE)).toContain('running and riding')
  })

  it('says which time off keeps strength out, and still says why for a kind it has no words for', () => {
    expect(timeOffLine('injury')).not.toEqual(timeOffLine('holiday'))
    expect(timeOffLine('sabbatical')).toEqual([expect.any(String)])
  })

  it('counts the days for strength from the day the plan starts, in its first Week', () => {
    const [line] = weekReasonLines({ reasons: [0], workouts: [EASY_RUN] }, [
      { code: 'strength-no-room', params: { from: 'friday' } },
    ])

    expect(line).toContain('Friday')
  })

  it('says nothing for a Week from an API older than its reasons', () => {
    expect(
      weekReasonLines({ workouts: [EASY_RUN] }, [tooShort('running', 40)])
    ).toEqual([])
  })
})

describe('why strength is the day before a long workout', () => {
  it('says so, as a reason for its day', () => {
    const { day } = workoutReasonLines(
      [{ code: 'strength-before-long-session', params: {} }],
      facts,
      'strength'
    )

    expect(day).toHaveLength(1)
  })
})
