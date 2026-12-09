import { describe, expect, it } from 'vitest'

import {
  leavesStepAtIntervals,
  thresholdProposalView,
  thresholdReminders,
} from './proposal-view'
import type { ThresholdProposalRow, ThresholdReminderRow } from './proposals'

const TODAY = new Date(2026, 11, 9)
const dayAfter1Dec = (n: number) => new Date(2026, 11, 1 + n, 12)

// Drops the spacing that keeps "/km" on one line, so a pace reads as typed.
const plain = (text: string) =>
  text.replaceAll('\u2060', '').replaceAll('\u00a0', ' ')

const ride = (
  change: Partial<ThresholdProposalRow> = {}
): ThresholdProposalRow => ({
  id: 'proposal',
  sport: 'cycling',
  measure: 'power',
  current: 248,
  proposed: 256,
  confidence: 'moderate',
  evidence: [
    { activityId: 'sweet-spot', estimate: 257 },
    { activityId: 'group-ride', estimate: 259 },
    { activityId: 'hills', estimate: 255 },
  ],
  zones: [
    { name: 'Active Recovery', before: 136, after: 141 },
    { name: 'Threshold', before: 260, after: 269 },
    { name: 'Anaerobic', before: 372, after: 384 },
    { name: 'Neuromuscular', before: null, after: null },
  ],
  workoutIds: ['a', 'b'],
  provider: 'intervals.icu',
  answer: null,
  ...change,
})

const known = [
  { id: 'sweet-spot', name: 'Sweet spot', startedAt: new Date(2026, 11, 1, 7) },
  { id: 'hills', name: 'Hill repeats', startedAt: new Date(2026, 10, 19, 7) },
]

const view = (row: ThresholdProposalRow) => {
  const shown = thresholdProposalView(row, known, TODAY)
  if (shown === undefined) throw new Error('not shown')
  return shown
}

const gist = (zones: ThresholdProposalRow['zones']) =>
  view(ride({ zones })).zoneGist

describe('a Threshold Proposal in words', () => {
  it('says the value was and now, why, how sure, and what it sets', () => {
    const shown = view(ride())

    expect(shown.why).toBe(
      '3 rides since 19 November say your threshold power is higher. TrainWise is fairly sure.'
    )
    expect(shown.zoneGist).toBe('Every power zone moves up 5 to 12 W.')
    expect(shown.plan).toBe('2 rides from tomorrow take their targets from it.')
  })

  it('names each Activity the phone holds, and still counts one it does not', () => {
    const { evidence } = view(ride())

    expect(
      evidence.map(({ title, day, value }) => [title, day, value])
    ).toEqual([
      ['Sweet spot', 'Tue 1 Dec', '257 W'],
      ['A ride', '', '259 W'],
      ['Hill repeats', 'Thu 19 Nov', '255 W'],
    ])
  })

  it('draws every Activity past the mark of the Threshold it beat', () => {
    const shown = view(ride())

    for (const { share } of shown.evidence)
      expect(share).toBeGreaterThan(shown.currentShare)
    expect(shown.currentShare).toBeGreaterThan(0)
  })

  it('reads a pace as minutes a kilometre, and a higher speed as faster', () => {
    const shown = view(
      ride({
        sport: 'running',
        measure: 'pace',
        current: 1000 / 278,
        proposed: 1000 / 272,
        confidence: 'high',
        evidence: [{ activityId: 'tempo', estimate: 1000 / 271 }],
        zones: [
          { name: 'Zone 1', before: 2.9, after: 2.95 },
          { name: 'Zone 2', before: 3.4, after: 3.5 },
        ],
      })
    )

    expect([shown.was, shown.now].map(plain)).toEqual(['4:38 /km', '4:32 /km'])
    expect(shown.why).toBe(
      '1 run says your threshold pace is faster. TrainWise is sure of it.'
    )
    expect(shown.zoneGist).toBe('Every pace zone moves 6 to 8 s/km faster.')
  })

  it('sums up the zones only when they all move one way, leaving out any that stay', () => {
    expect(
      gist([
        { name: 'Z1', before: 136, after: 136 },
        { name: 'Z2', before: 186, after: 193 },
      ])
    ).toBe('Every power zone moves up 7 W.')
    expect(
      gist([
        { name: 'Z1', before: 136, after: 130 },
        { name: 'Z2', before: 186, after: 193 },
      ])
    ).toBeUndefined()
  })

  it('leaves out a measure this build cannot show', () => {
    expect(
      thresholdProposalView(ride({ measure: 'heart rate' }), known, TODAY)
    ).toBeUndefined()
  })
})

const reminder = (
  change: Partial<ThresholdReminderRow> = {}
): ThresholdReminderRow => ({
  proposalId: 'proposal',
  commandId: 'command',
  sport: 'cycling',
  measure: 'power',
  current: 248,
  proposed: 256,
  provider: 'intervals.icu',
  approvedAt: new Date(2026, 11, 1),
  ...change,
})

const ids = (shown: readonly { id: string }[]) => shown.map(({ id }) => id)

describe('the reminder to set an approved Threshold at Intervals.icu', () => {
  it('says what to set, where, and by its name there', () => {
    const [shown] = thresholdReminders([reminder()], () => 248, TODAY)

    expect(shown?.step).toBe('Set it to 256 W at Intervals.icu')
    expect(shown?.where).toBe(
      'In its cycling settings, where it is called FTP.'
    )
  })

  it('stays while Intervals.icu holds the old value, and goes once it holds any other', () => {
    expect(ids(thresholdReminders([reminder()], () => 248, TODAY))).toEqual([
      'proposal',
    ])
    expect(thresholdReminders([reminder()], () => 256, TODAY)).toEqual([])
    expect(thresholdReminders([reminder()], () => 252, TODAY)).toEqual([])
  })

  it('matches a pace as shown, since one set in minutes a kilometre is never the exact speed', () => {
    const pace = reminder({
      sport: 'running',
      measure: 'pace',
      current: 1000 / 278,
      proposed: 1000 / 272,
    })

    // 3.597 m/s reads 4:38 /km, the old pace, though it is not exactly 1000 / 278.
    expect(ids(thresholdReminders([pace], () => 3.597, TODAY))).toEqual([
      'proposal',
    ])
  })

  it('goes after 14 days, whatever Intervals.icu holds', () => {
    expect(
      ids(thresholdReminders([reminder()], () => 248, dayAfter1Dec(13)))
    ).toEqual(['proposal'])
    expect(
      thresholdReminders([reminder()], () => 248, dayAfter1Dec(15))
    ).toEqual([])
  })
})

describe('approving a Threshold Proposal', () => {
  it('leaves a step at Intervals.icu while TrainWise cannot be reached, unless the phone knows the Athlete is synthetic', () => {
    expect(leavesStepAtIntervals({ status: 'unknown' }, 'connected')).toBe(true)
    expect(leavesStepAtIntervals({ status: 'unknown' }, undefined)).toBe(true)
    expect(leavesStepAtIntervals({ status: 'unknown' }, 'not connected')).toBe(
      false
    )
    expect(
      leavesStepAtIntervals(
        { status: 'not connected', required: false },
        'connected'
      )
    ).toBe(false)
  })
})
