import { describe, expect, it } from 'vitest'

import { readSearchQuery } from './search-query'

describe('what the operator typed into the search', () => {
  it('is an email, plain or as a mail app copies it', () => {
    for (const typed of [
      ' Runner+tri@example.com ',
      'A Runner <Runner+tri@example.com>',
      'mailto:Runner+tri@example.com',
      '<Runner+tri@example.com>;',
      'Runner+tri@example.com.,',
    ])
      expect(readSearchQuery(typed)).toEqual({
        kind: 'email',
        email: 'Runner+tri@example.com',
      })
  })

  it('is an Athlete id, in either case', () => {
    expect(readSearchQuery('0198F2C4-7D1E-7A3B-8C5D-1234567890AB')).toEqual({
      kind: 'athlete',
      athleteId: '0198f2c4-7d1e-7a3b-8c5d-1234567890ab',
    })
  })

  it('is a ticket number, with or without its #', () => {
    for (const typed of ['1042', '#1042'])
      expect(readSearchQuery(typed)).toEqual({
        kind: 'ticket',
        ticketNumber: 1042,
      })
  })

  it('is nothing to search for when it is a name or part of an email', () => {
    for (const typed of ['', 'Runner', '@example.com', 'a b@example.com'])
      expect(readSearchQuery(typed)).toEqual({ kind: 'other' })
  })
})
