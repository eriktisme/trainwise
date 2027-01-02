import { describe, expect, it } from 'vitest'

import { fileNameOn, tokenLine } from './wording'

const TOKEN = {
  createdAt: '2026-12-22T09:00:00.000Z',
  expiresAt: '2027-03-22T09:00:00.000Z',
  lastUsedAt: null,
}

describe('the Export screen', () => {
  it("names the file by the phone's own day, so two copies of one day replace each other", () => {
    expect(fileNameOn('trainwise-export', new Date(2027, 0, 5, 23, 30))).toBe(
      'trainwise-export-2027-01-05.json'
    )
  })

  it('says a token stopped working once its 90 days have passed', () => {
    expect(tokenLine(TOKEN, new Date('2027-03-21T12:00:00Z')).current).toBe(
      true
    )
    expect(tokenLine(TOKEN, new Date('2027-03-22T09:00:01Z'))).toMatchObject({
      current: false,
    })
  })
})
