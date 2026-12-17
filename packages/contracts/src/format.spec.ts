import { describe, expect, it } from 'vitest'

import {
  formatBestTime,
  formatChange,
  formatCount,
  formatDate,
  formatDay,
  formatDayOfYear,
  formatDays,
  formatHours,
  formatDistance,
  formatDuration,
  formatHeartRate,
  formatLongDay,
  formatLongMonth,
  formatPace,
  formatPaceOfSpeed,
  formatPaceRange,
  formatPower,
  formatRecentDay,
  formatTime,
  keepTogether,
} from './format'

describe('formatCount', () => {
  it("groups the thousands with a comma, whatever the phone's region", () => {
    expect(formatCount(412)).toBe('412')
    expect(formatCount(1037)).toBe('1,037')
  })
})

describe('formatBestTime', () => {
  it('shows minutes and seconds, with hours only from an hour', () => {
    expect(formatBestTime(82)).toBe('1:22')
    expect(formatBestTime(2772)).toBe('46:12')
    expect(formatBestTime(6090)).toBe('1:41:30')
  })
})

describe('formatLongMonth', () => {
  it('names the year only for another year than today', () => {
    const today = new Date(2026, 11, 17)
    expect(formatLongMonth(new Date(2026, 9, 3), today)).toBe('October')
    expect(formatLongMonth(new Date(2025, 11, 20), today)).toBe('December 2025')
  })
})

describe('formatDuration', () => {
  it('shows hours and minutes, with the minutes always two digits', () => {
    expect(formatDuration(5100)).toBe('1 h 25')
    expect(formatDuration(3720)).toBe('1 h 02')
  })

  it('shows minutes alone under an hour', () => {
    expect(formatDuration(3180)).toBe('53 min')
  })

  it('rounds to the nearest minute, carrying into the hour', () => {
    expect(formatDuration(3599)).toBe('1 h 00')
  })
})

describe('keepTogether', () => {
  it('never breaks a line inside a duration, before an arrow or before a dot', () => {
    expect(keepTogether('Endurance ride · Ride · 1 h 05 · Z2')).toBe(
      'Endurance ride\u00a0· Ride\u00a0· 1\u00a0h\u00a005\u00a0· Z2'
    )
    expect(keepTogether('Load 325 → 317 · 50 min → 40 min')).toBe(
      'Load 325\u00a0→ 317\u00a0· 50\u00a0min\u00a0→ 40\u00a0min'
    )
  })
})

describe('formatDistance', () => {
  it('shows kilometres to one decimal', () => {
    expect(formatDistance(12_440)).toBe('12.4 km')
    expect(formatDistance(10_000)).toBe('10.0 km')
  })

  it('shows metres under a kilometre, until they round up to one', () => {
    expect(formatDistance(850)).toBe('850 m')
    expect(formatDistance(999.6)).toBe('1.0 km')
  })

  it('drops the decimal from 100 km, and groups the thousands', () => {
    expect(formatDistance(312_400)).toBe('312 km')
    expect(formatDistance(1_250_000)).toBe('1,250 km')
  })
})

describe('formatPace', () => {
  it('shows minutes and two-digit seconds per kilometre', () => {
    expect(formatPace(278)).toBe('4:38\u00a0/\u2060km')
    expect(formatPace(305)).toBe('5:05\u00a0/\u2060km')
  })

  it('rounds to the nearest second, carrying into the minute', () => {
    expect(formatPace(299.6)).toBe('5:00\u00a0/\u2060km')
  })
})

// Local times, as a person reads them on their phone.
describe('formatTime', () => {
  it('uses the 24-hour clock, with two-digit hours', () => {
    expect(formatTime(new Date(2026, 11, 6, 18, 2))).toBe('18:02')
    expect(formatTime(new Date(2026, 11, 7, 7, 5))).toBe('07:05')
  })
})

describe('formatDay', () => {
  it('puts the weekday, then the day, then the month', () => {
    expect(formatDay(new Date(2026, 11, 6, 23, 59))).toBe('Sun 6 Dec')
  })
})

describe('formatDate', () => {
  it('puts the day first, and spells out the month', () => {
    expect(formatDate(new Date(2026, 11, 7))).toBe('7 December 2026')
  })
})

describe('formatPaceRange', () => {
  it('shows the faster end first, with the unit once', () => {
    expect(formatPaceRange(269, 277)).toBe('4:29–4:37\u00a0/\u2060km')
  })

  it('never lets a line break split "/km" from its time', () => {
    for (const pace of [formatPace(278), formatPaceRange(269, 277)]) {
      expect(pace).not.toMatch(/ |\/km/)
    }
  })
})

describe('formatPaceOfSpeed', () => {
  it('turns a speed in metres per second into a pace per kilometre', () => {
    expect(formatPaceOfSpeed(1000 / 278)).toBe('4:38\u00a0/\u2060km')
    expect(formatPaceOfSpeed(4)).toBe('4:10\u00a0/\u2060km')
  })
})

describe('formatPower', () => {
  it('shows whole watts', () => {
    expect(formatPower(245)).toBe('245 W')
    expect(formatPower(260.4)).toBe('260 W')
  })
})

describe('formatHeartRate', () => {
  it('shows whole beats per minute', () => {
    expect(formatHeartRate(171)).toBe('171 bpm')
    expect(formatHeartRate(162.6)).toBe('163 bpm')
  })
})

describe('formatLongDay', () => {
  it('spells out the weekday and the month', () => {
    expect(formatLongDay(new Date(2026, 0, 14, 18, 5))).toBe(
      'Wednesday 14 January'
    )
  })
})

describe('formatRecentDay', () => {
  const now = new Date(2026, 11, 7, 9, 0)

  it('says today and yesterday by name', () => {
    expect(formatRecentDay(new Date(2026, 11, 7, 6, 0), now)).toBe('Today')
    expect(formatRecentDay(new Date(2026, 11, 6, 23, 30), now)).toBe(
      'Yesterday'
    )
  })

  it('gives the weekday within the last week, and the date before it', () => {
    expect(formatRecentDay(new Date(2026, 11, 2, 18, 0), now)).toBe('Wednesday')
    expect(formatRecentDay(new Date(2026, 10, 30, 18, 0), now)).toBe(
      'Mon 30 Nov'
    )
    expect(formatRecentDay(new Date(2025, 11, 31, 18, 0), now)).toBe(
      '31 December 2025'
    )
  })
})

describe('formatChange', () => {
  it('signs a rise and a fall, and leaves no change unsigned', () => {
    expect(formatChange(3.4)).toBe('+3')
    expect(formatChange(-6.8)).toBe('\u22127')
    expect(formatChange(0.3)).toBe('0')
  })

  it('keeps the decimals it is asked for', () => {
    expect(formatChange(0.58, 1)).toBe('+0.6')
  })
})

describe('formatHours', () => {
  it('shows whole hours bare and half hours to one decimal', () => {
    expect(formatHours(6)).toBe('6 h')
    expect(formatHours(6.5)).toBe('6.5 h')
  })
})

describe('formatDays', () => {
  const today = new Date(2027, 0, 10)

  it('says the month once within one month', () => {
    expect(formatDays(new Date(2027, 2, 3), new Date(2027, 2, 17), today)).toBe(
      '3 to 17 March'
    )
  })

  it('names both months across two', () => {
    expect(formatDays(new Date(2027, 2, 28), new Date(2027, 3, 4), today)).toBe(
      '28 March to 4 April'
    )
  })

  it('names both years across a new year, and a year other than this one', () => {
    expect(
      formatDays(new Date(2027, 11, 28), new Date(2028, 0, 4), today)
    ).toBe('28 December 2027 to 4 January 2028')
    expect(formatDays(new Date(2028, 2, 3), new Date(2028, 2, 17), today)).toBe(
      '3 to 17 March 2028'
    )
  })
})

describe('formatDayOfYear', () => {
  it('leaves out the year only when it is this one', () => {
    const today = new Date(2027, 0, 10)
    expect(formatDayOfYear(new Date(2027, 2, 3), today)).toBe('3 March')
    expect(formatDayOfYear(new Date(2028, 2, 3), today)).toBe('3 March 2028')
  })
})
