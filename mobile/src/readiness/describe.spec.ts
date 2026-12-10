import { describe, expect, it } from 'vitest'

import { conditionByDay } from '@/condition/condition'
import { rangeLayout } from '@/ui/range'

import { describeReadiness, groupParts, workedOutLine } from './describe'
import { sampleReadiness, sampleWellness } from './fixtures'
import { formWeek, weekOf, wellnessWeek } from './week'

const TODAY = '2026-12-10'
const SAMPLES = sampleReadiness(TODAY, '2026-12-08')

const view = (name: keyof typeof SAMPLES) =>
  describeReadiness(SAMPLES[name], TODAY)

describe('Readiness in words', () => {
  it('says go easier with the two parts off, and counts only the side that means less recovered', () => {
    const shown = view('go-easier')
    expect(shown).toMatchObject({
      kind: 'judged',
      word: 'Go easier',
      reasons: [
        'Your resting heart rate is higher than usual.',
        'Your HRV is lower than usual.',
      ],
      unwell: undefined,
    })
    const { against, usual } = groupParts(shown.parts)
    expect(against.map(({ part }) => part)).toEqual([
      'resting-heart-rate',
      'hrv',
    ])
    // Form above its range is fresher, which never counts against the day.
    expect(usual.find(({ part }) => part === 'form')).toMatchObject({
      words: 'Fresher than usual',
      against: false,
    })
  })

  it('words a held part as days off, and eases off if unwell without naming any illness', () => {
    const shown = view('easy-only')
    expect(shown).toMatchObject({
      kind: 'judged',
      word: 'Easy only',
      reasons: [
        'Your resting heart rate has been higher than usual for 3 days, well above it today.',
        'Your HRV is lower than usual.',
      ],
      unwell:
        'If you feel unwell, ease off and take time off until you feel better.',
    })
  })

  it('keeps a ready day ready with one sign alone, and says why', () => {
    expect(view('ready')).toMatchObject({
      word: 'Ready',
      reasons: [
        'Your sleep was well below its usual range.',
        'One sign alone does not change the day.',
      ],
    })
  })

  it('shows a value from an earlier day with its day, and a missing HRV in words, neither counted', () => {
    const { notCounted } = groupParts(view('novice').parts)
    expect(notCounted).toMatchObject([
      { part: 'sleep', quality: 'earlier', brief: 'Tuesday', against: false },
      { part: 'hrv', quality: 'missing' },
    ])
    expect(notCounted[1]?.bar).toBeUndefined()
  })

  it('in the first weeks judges nothing and says how many more days the soonest range needs', () => {
    const shown = view('first-weeks')
    expect(shown).toMatchObject({ kind: 'too-little', moreDays: 9 })
    expect(shown.parts.every(({ bar }) => bar === undefined)).toBe(true)
    expect(shown.parts[0]?.brief).toBe('9 more days')
  })

  it('with no sleep, resting heart rate or HRV at all, asks for a source rather than judging', () => {
    expect(view('no-wellness').kind).toBe('needs-wellness')
  })

  it('skips a part and a reason the phone does not know yet', () => {
    const shown = describeReadiness(
      {
        ...SAMPLES['go-easier'],
        reasons: [
          ...SAMPLES['go-easier'].reasons,
          { code: 'off', params: { part: 'check-in', position: 'below' } },
        ],
        parts: [
          ...SAMPLES['go-easier'].parts,
          { ...SAMPLES['go-easier'].parts[0]!, part: 'check-in' },
        ],
      },
      TODAY
    )
    expect(shown.parts).toHaveLength(4)
    expect(shown.kind === 'judged' && shown.reasons).toHaveLength(2)
  })

  it('says when an earlier day’s Readiness was worked out, never as this morning', () => {
    const at = new Date(2026, 11, 9, 6, 40)
    expect(workedOutLine(at, '2026-12-09', TODAY)).toBe(
      'Worked out at 06:40 yesterday'
    )
    expect(workedOutLine(at, TODAY, TODAY)).toBe(
      'Worked out at 06:40 this morning'
    )
  })
})

describe('a part’s week', () => {
  const part = SAMPLES['go-easier'].parts[2]!
  const wellness = sampleWellness(weekOf(TODAY))

  it('reads the part’s own source, leaves a gap for a day with none, and never draws a value no body produces', () => {
    const hrv = wellnessWeek(part, 'hrv', wellness, TODAY, TODAY)
    expect(hrv.map(({ shown }) => shown)).toEqual([
      '66 ms',
      '64 ms',
      'No value',
      '61 ms',
      '63 ms',
      '60 ms',
      '59 ms',
    ])
    const rhr = wellnessWeek(
      SAMPLES['go-easier'].parts[1]!,
      'resting-heart-rate',
      wellness,
      TODAY,
      TODAY
    )
    expect(rhr[4]?.shown).toBe('300 bpm, left out')
    expect(rhr[4]?.value).toBeUndefined()
  })

  it('takes Form as the Athlete woke, the end of the day before, from the phone’s Activities', () => {
    const days = conditionByDay(
      [{ startedAt: new Date(2026, 11, 9, 7), trainingLoad: 100 }],
      new Date(2026, 11, 10)
    )
    const week = formWeek(days, TODAY, TODAY)
    expect(week.at(-1)?.shown).toBe('\u221211')
    expect(week.at(-2)?.shown).toBe('No value')
  })
})

describe('the range bar', () => {
  it('keeps the range in the middle, and a value far outside on the bar and outside the band', () => {
    const inside = rangeLayout(44, 49, 46)
    expect(inside.from).toBeGreaterThan(20)
    expect(inside.to).toBeLessThan(80)
    const far = rangeLayout(44, 49, 70)
    expect(far.at).toBeLessThanOrEqual(100)
    expect(far.at).toBeGreaterThan(far.to)
  })
})
