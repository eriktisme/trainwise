import { describe, expect, it } from 'vitest'

import { widgetSizesToTell } from './installs'

const MONDAY = '2026-11-30'
const TUESDAY = '2026-12-01'

describe('which Today widgets the athlete has added', () => {
  it('names each size once in plain words, whatever WidgetKit calls it', () => {
    expect(
      widgetSizesToTell(
        ['accessoryRectangular', 'systemSmall', 'systemSmall'],
        null,
        MONDAY
      )
    ).toEqual(['small', 'lock'])
  })

  it('is told at most once a day', () => {
    expect(widgetSizesToTell(['systemMedium'], MONDAY, MONDAY)).toBeUndefined()
    expect(widgetSizesToTell(['systemMedium'], MONDAY, TUESDAY)).toEqual([
      'medium',
    ])
  })

  it('tells nothing with no widget added, or only a size TrainWise does not offer', () => {
    expect(widgetSizesToTell([], null, MONDAY)).toBeUndefined()
    expect(widgetSizesToTell(['systemLarge'], null, MONDAY)).toBeUndefined()
  })
})
