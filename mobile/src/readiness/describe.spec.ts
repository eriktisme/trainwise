import { describe, expect, it } from 'vitest'

import { conditionByDay } from '@/condition/condition'
import { rangeLayout } from '@/ui/range'

import {
  describeReadiness,
  groupParts,
  readinessDay,
  type ReadinessView,
  type TodayPlanned,
  shownToday,
  workedOutLine,
} from './describe'
import { sampleReadiness, sampleWellness } from './fixtures'
import { formWeek, weekOf, wellnessWeek } from './week'

const TODAY = '2026-12-10'
const SAMPLES = sampleReadiness(TODAY, '2026-12-08')

const view = (name: keyof typeof SAMPLES) =>
  describeReadiness(SAMPLES[name], TODAY, 'training')

const groups = (shown: ReadinessView) =>
  groupParts(shown.parts, shown.kind === 'judged')

const names = (parts: readonly { part: string }[]) =>
  parts.map(({ part }) => part)

describe('Readiness in words', () => {
  it('keeps the reading but gives no advice for training on a day with nothing planned', () => {
    const means = (name: keyof typeof SAMPLES, planned: TodayPlanned) => {
      const shown = describeReadiness(SAMPLES[name], TODAY, planned)
      return shown.kind === 'judged' ? shown.means : undefined
    }
    // Every judgement reads the same with nothing to train, so none of them advises.
    expect(means('go-easier', 'nothing')).toBe(means('ready', 'nothing'))
    expect(means('go-easier', 'nothing')).not.toBe(
      means('go-easier', 'training')
    )
    // The reading and how recovery looks stay as they are.
    const { means: _planned, ...reading } = view('go-easier') as Extract<
      ReadinessView,
      { kind: 'judged' }
    >
    expect(
      describeReadiness(SAMPLES['go-easier'], TODAY, 'nothing')
    ).toMatchObject(reading)
    // With no plan, a ready day has no plan to train as.
    expect(means('ready', 'no-plan')).not.toBe(means('ready', 'training'))
  })

  it('counts only the side that means less recovered against today', () => {
    const shown = view('go-easier')
    expect(shown.kind === 'judged' && shown.judgement).toBe('go-easier')
    const { against, usual } = groups(shown)
    expect(names(against)).toEqual(['resting-heart-rate', 'hrv'])
    expect(against.map(({ arrow }) => arrow)).toEqual(['up', 'down'])
    // Said in a word too, so colour is never the only sign it counts.
    expect(against.every(({ brief }) => brief.includes('counts'))).toBe(true)
    // Form above its range is fresher, which never counts against the day.
    expect(usual.find(({ part }) => part === 'form')).toMatchObject({
      arrow: 'up',
      against: false,
    })
  })

  it('words a held part once, and eases off if unwell', () => {
    const shown = view('easy-only')
    expect(shown.kind === 'judged' && shown.reasons).toHaveLength(2)
    expect(shown.kind === 'judged' && shown.unwell).toBeTruthy()
  })

  it('keeps a ready day ready with one sign alone', () => {
    const shown = view('ready')
    expect(shown.kind === 'judged' && shown.judgement).toBe('ready')
    expect(names(groups(shown).against)).toEqual(['sleep'])
  })

  it('says where another source recorded a night far from the one counted', () => {
    const ready = SAMPLES.ready
    const shown = describeReadiness(
      {
        ...ready,
        parts: ready.parts.map((part) =>
          part.part === 'sleep'
            ? {
                ...part,
                disagreement: { provider: 'apple health', value: 6 * 3600 },
              }
            : part
        ),
      },
      TODAY,
      'training'
    )
    const sleep = shown.parts.find(({ part }) => part === 'sleep')
    expect(sleep?.source).toContain('Apple Health')
    expect(sleep?.source).toContain('6 h 00')
    const others = shown.parts.filter(({ part }) => part !== 'sleep')
    expect(others.some(({ source }) => source.includes('Apple Health'))).toBe(
      false
    )
  })

  it('shows a value from an earlier day with its day, and a missing HRV, neither counted', () => {
    const { notCounted } = groups(view('novice'))
    expect(notCounted).toMatchObject([
      { part: 'sleep', quality: 'earlier', brief: 'Tuesday', against: false },
      { part: 'hrv', quality: 'missing' },
    ])
    expect(notCounted[1]?.bar).toBeUndefined()
  })

  it('keeps an earlier value’s day even with no usual range', () => {
    const novice = SAMPLES.novice
    const [sleep, ...rest] = novice.parts
    const shown = describeReadiness(
      { ...novice, parts: [{ ...sleep!, usualRange: null }, ...rest] },
      TODAY,
      'training'
    )
    expect(shown.parts[0]).toMatchObject({
      quality: 'earlier',
      brief: 'Tuesday',
    })
  })

  it('counts nothing with no judgement, though Form is measured off', () => {
    const shown = describeReadiness(
      {
        ...SAMPLES['first-weeks'],
        parts: [
          ...SAMPLES['first-weeks'].parts.slice(0, 3),
          { ...SAMPLES.novice.parts[3]!, value: -25, position: 'below' },
        ],
      },
      TODAY,
      'training'
    )
    const { against, measured } = groups(shown)
    expect(against).toEqual([])
    expect(measured).toMatchObject([
      { part: 'form', against: false, arrow: 'down' },
    ])
  })

  it('in the first weeks names only the parts the watch sends', () => {
    const [sleep, rhr, hrv, form] = SAMPLES['first-weeks'].parts
    const shown = describeReadiness(
      {
        ...SAMPLES['first-weeks'],
        parts: [
          sleep!,
          rhr!,
          { ...hrv!, quality: 'missing', value: null },
          form!,
        ],
      },
      TODAY,
      'training'
    )
    expect(shown.kind === 'too-little' && shown.sends).not.toContain('HRV')
  })

  it('in the first weeks judges nothing and waits for the soonest range', () => {
    const shown = view('first-weeks')
    expect(shown).toMatchObject({ kind: 'too-little', moreDays: 9 })
    expect(shown.parts.every(({ bar }) => bar === undefined)).toBe(true)
  })

  it('with no sleep, resting heart rate or HRV at all, asks for a source', () => {
    expect(view('no-wellness').kind).toBe('needs-wellness')
  })

  it('puts a part with a quality it has no words for under not counted, never asking for a source', () => {
    const shown = describeReadiness(
      {
        ...SAMPLES['no-wellness'],
        parts: [
          { ...SAMPLES['go-easier'].parts[0]!, quality: 'estimated' },
          ...SAMPLES['no-wellness'].parts.slice(1),
        ],
      },
      TODAY,
      'training'
    )
    expect(shown.kind).toBe('too-little')
    expect(groups(shown).notCounted[0]).toMatchObject({
      part: 'sleep',
      quality: 'other',
    })
  })

  it('takes the Athlete’s answers as their own, counted only beside a part measured off', () => {
    const shown = view('checked-in')
    expect(shown.answers).toMatchObject([
      { question: 'energy', counted: true },
      { question: 'motivation', counted: false },
    ])
    expect(shown.parts.map(({ part }) => part)).not.toContain('energy')
    expect(shown.kind === 'judged' && shown.reasons).toHaveLength(2)
  })

  it('adds a line for a reason it has no words for, and skips a part it does not know', () => {
    const base = SAMPLES['go-easier']
    const shown = describeReadiness(
      {
        ...base,
        reasons: [...base.reasons, { code: 'new-sign', params: {} }],
        parts: [...base.parts, { ...base.parts[0]!, part: 'check-in' }],
      },
      TODAY,
      'training'
    )
    expect(shown.parts).toHaveLength(4)
    expect(shown.kind === 'judged' && shown.reasons).toHaveLength(3)
  })

  it('names today and yesterday in a sentence, and keeps a weekday as it is', () => {
    expect(readinessDay('2026-12-09', TODAY)).toBe('yesterday')
    expect(readinessDay('2026-12-07', TODAY)).toBe('Monday')
  })

  it('says when Readiness was worked out in words that fit the hour and the day', () => {
    const line = (day: number, hours: number, minutes = 0) =>
      workedOutLine(new Date(2026, 11, day, hours, minutes), TODAY)
    expect(line(10, 20, 17)).toBe('Worked out at 20:17 this evening')
    expect(line(10, 6, 40)).toBe('Worked out at 06:40 this morning')
    expect(line(10, 12)).toBe('Worked out at 12:00 this afternoon')
    expect(line(10, 0, 20)).toBe('Worked out at 00:20 today')
    expect(line(10, 4, 59)).toBe('Worked out at 04:59 today')
    expect(line(10, 5)).toBe('Worked out at 05:00 this morning')
    expect(line(10, 17, 59)).toBe('Worked out at 17:59 this afternoon')
    expect(line(10, 18)).toBe('Worked out at 18:00 this evening')
    expect(line(9, 23, 10)).toBe('Worked out at 23:10 yesterday')
    expect(line(7, 6, 40)).toBe('Worked out at 06:40 on Monday')
    // The phone's own zone, Amsterdam here, so 23:30 UTC is just after midnight there.
    expect(workedOutLine(new Date('2026-12-09T23:30:00Z'), TODAY)).toBe(
      'Worked out at 00:30 today'
    )
  })

  it('shows a Readiness dated after the phone’s day as today’s', () => {
    expect(shownToday('2026-12-11', TODAY)).toBe('2026-12-11')
    expect(shownToday('2026-12-09', TODAY)).toBe(TODAY)
  })
})

describe('a part’s week', () => {
  const part = SAMPLES['go-easier'].parts[2]!
  const wellness = sampleWellness(weekOf(TODAY))

  it('reads the part’s own source, leaves a gap for a day with none, and never draws a value no body produces', () => {
    const hrv = wellnessWeek(part, 'hrv', wellness, TODAY, TODAY)
    expect(hrv.map(({ value }) => value)).toEqual([
      66,
      64,
      undefined,
      61,
      63,
      60,
      59,
    ])
    expect(hrv.map(({ short }) => short)).toEqual([
      'Fri',
      'Sat',
      'Sun',
      'Mon',
      'Tue',
      'Wed',
      'Thu',
    ])
    const rhr = wellnessWeek(
      SAMPLES['go-easier'].parts[1]!,
      'resting-heart-rate',
      wellness,
      TODAY,
      TODAY
    )
    expect(rhr[4]?.value).toBeUndefined()
    expect(rhr[4]?.shown).toContain('300')
  })

  it('takes Form as the Athlete woke, the end of the day before, from the phone’s Activities', () => {
    const days = conditionByDay(
      [{ startedAt: new Date(2026, 11, 9, 7), trainingLoad: 100 }],
      new Date(2026, 11, 10)
    )
    const week = formWeek(days, TODAY, TODAY)
    expect(week.at(-1)?.value).toBeLessThan(0)
    expect(week.at(-2)?.value).toBeUndefined()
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
