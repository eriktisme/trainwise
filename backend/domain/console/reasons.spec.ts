import { describe, expect, it } from 'vitest'

import {
  PROPOSAL_REASONS,
  READINESS_REASONS,
  TRADE_OFF_REASONS,
} from '@/domain/engine'

import { reasonSentence } from './reasons'

const ENGINE = {
  ...PROPOSAL_REASONS,
  ...READINESS_REASONS,
  ...TRADE_OFF_REASONS,
}

describe('a reason behind the health data gate', () => {
  it('has words for every reason the engine gives', () => {
    const wordless = Object.keys(ENGINE).filter((code) =>
      reasonSentence({ code, params: {} }).includes('no words')
    )

    expect(wordless).toEqual([])
  })

  it.each([
    ['free text', 'my knee clicks'],
    ['a UUID of no RFC version', '11111111-2222-0333-0444-555555555555'],
    ['a hash', '9f86d081884c7d659a2feaa0c55ad015'],
    ['the name of something every object has', 'constructor'],
  ])('never says %s, whichever value holds it', (_, stray) => {
    const said = Object.entries(ENGINE).map(([code, { params }]) =>
      reasonSentence({
        code,
        params: Object.fromEntries(
          [...params, 'by', 'note'].map((name) => [name, stray])
        ),
      })
    )

    expect(said.filter((each) => each.includes(stray))).toEqual([])
    expect(said.join()).not.toMatch(/undefined|NaN|function/)
  })

  it('reads as a sentence, even with nothing stored beside it, and never repeats a code without words', () => {
    const shortened = {
      change: 'shortened',
      sport: 'cycling',
      kind: 'long',
      from: 120,
      minutes: 75,
    }
    const hrv = { part: 'hrv', position: 'below' }

    expect([
      reasonSentence({ code: 'off', params: hrv }),
      reasonSentence({ code: 'easier-day', params: shortened }),
      reasonSentence({ code: 'moved', params: null }),
      reasonSentence({ code: 'brand-new', params: null }),
    ]).toEqual([
      'Heart rate variability below their usual',
      'Long ride shortened from 2 h 00 to 1 h 15',
      'They chose moving the workout on an unknown day',
      'A reason the console has no words for',
    ])
  })
})
