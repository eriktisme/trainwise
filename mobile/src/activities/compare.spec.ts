import { describe, expect, it } from 'vitest'

import {
  type Comparison,
  comparisonHeadline,
  type StepRow,
  stepRows,
} from './compare'

type Step = NonNullable<Comparison['steps']>[number]

const step = (kind: Step['kind'], measures: Partial<Step>): Step => ({
  kind,
  time: null,
  pace: null,
  power: null,
  heartRate: null,
  trainingLoad: null,
  ...measures,
})

// The format keeps "/km" on the line with its number, which is not what this checks.
const unbroken = (text: string) =>
  text.replaceAll('\u2060', '').replaceAll('\u00a0', ' ')
const plain = (rows: readonly StepRow[]) =>
  rows.map((row) => ({
    ...row,
    planned: unbroken(row.planned),
    done: unbroken(row.done),
  }))

const BLOCK_PACE = { low: 275, high: 285 }

const THRESHOLD_RUN: Comparison = {
  completion: 'completed',
  time: { planned: 3300, done: 3372, verdict: 'on-target' },
  trainingLoad: { planned: 78, done: 81, verdict: 'on-target' },
  steps: [
    step('warm-up', {
      time: { planned: 600, done: 610, verdict: 'on-target' },
      pace: { low: 330, high: 360, done: 341, verdict: 'on-target' },
    }),
    step('work', {
      pace: { ...BLOCK_PACE, done: 280, verdict: 'on-target' },
    }),
    step('work', {
      pace: { ...BLOCK_PACE, done: 291, verdict: 'under' },
    }),
    step('cool-down', {
      time: { planned: 600, done: 420, verdict: 'under' },
    }),
  ],
}

describe('planned versus done, step by step', () => {
  it("reads a run's steps by pace, numbering the blocks, and says how each was off in words", () => {
    expect(plain(stepRows(THRESHOLD_RUN.steps ?? [], 'running'))).toEqual([
      {
        name: 'Warm-up',
        planned: '5:30–6:00 /km',
        done: '5:41 /km',
        verdict: 'on-target',
        words: 'on target',
      },
      {
        name: 'Block 1',
        planned: '4:35–4:45 /km',
        done: '4:40 /km',
        verdict: 'on-target',
        words: 'on target',
      },
      {
        name: 'Block 2',
        planned: '4:35–4:45 /km',
        done: '4:51 /km',
        verdict: 'under',
        words: 'slower',
      },
      {
        name: 'Cool-down',
        planned: '10 min',
        done: '7 min',
        verdict: 'under',
        words: 'shorter',
      },
    ])
  })

  it('reads a ride by power, and by heart rate where the bike recorded no power', () => {
    const rows = stepRows(
      [
        step('work', {
          power: { low: 238, high: 263, done: 270, verdict: 'over' },
          heartRate: { low: 150, high: 160, done: 158, verdict: 'on-target' },
        }),
        step('work', {
          heartRate: { low: 150, high: 160, done: 155, verdict: 'on-target' },
        }),
      ],
      'cycling'
    )

    expect(
      rows.map(({ planned, done, words }) => [planned, done, words])
    ).toEqual([
      ['238–263 W', '270 W', 'higher'],
      ['150–160 bpm', '155 bpm', 'on target'],
    ])
  })

  it('shows a planned block that was not done, and counts it in the line above', () => {
    const short: Comparison = {
      ...THRESHOLD_RUN,
      completion: 'partly-completed',
      steps: [
        step('work', {
          pace: { ...BLOCK_PACE, done: 280, verdict: 'on-target' },
        }),
        step('work', {}),
      ],
    }

    expect(
      stepRows(short.steps ?? [], 'running').map(({ name, done }) => [
        name,
        unbroken(done),
      ])
    ).toEqual([
      ['Block 1', '4:40 /km'],
      ['Block 2', 'Not done'],
    ])
    expect(comparisonHeadline(short, 'running')).toBe(
      'Partly done · 1 of 2 blocks on pace'
    )
  })
})

describe('the line under an Activity that carried out a Workout', () => {
  it('says whether it was done as planned, and how many blocks were on target', () => {
    expect(comparisonHeadline(THRESHOLD_RUN, 'running')).toBe(
      'Done as planned · 1 of 2 blocks on pace'
    )
    expect(
      comparisonHeadline(
        { ...THRESHOLD_RUN, completion: 'partly-completed', steps: null },
        'running'
      )
    ).toBe('Partly done')
  })

  it('says so when the load was off by more than a tenth, though every block was on pace', () => {
    const easy = {
      ...THRESHOLD_RUN,
      steps: THRESHOLD_RUN.steps?.slice(0, 2) ?? null,
    }

    expect(
      comparisonHeadline(
        { ...easy, trainingLoad: { planned: 42, done: 52, verdict: 'over' } },
        'running'
      )
    ).toBe('Done, harder than planned · 1 of 1 block on pace')
    expect(
      comparisonHeadline(
        { ...easy, trainingLoad: { planned: 42, done: 30, verdict: 'under' } },
        'running'
      )
    ).toBe('Done, lighter than planned · 1 of 1 block on pace')
  })
})
