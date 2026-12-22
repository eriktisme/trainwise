import { describe, expect, it } from 'vitest'

import { whyOf } from './why'

const form = (fields: Record<string, string>) => {
  const data = new FormData()
  for (const [name, value] of Object.entries(fields)) data.set(name, value)
  return data
}

describe('why an operator looks', () => {
  it('is the reason they chose, with the ticket they named', () => {
    expect(whyOf(form({ reason: 'answering_ticket', ticket: '12' }))).toEqual({
      reason: 'answering_ticket',
      ticketNumber: 12,
    })
    expect(whyOf(form({ reason: 'incident', ticket: '' }))).toEqual({
      reason: 'incident',
    })
  })

  it('is never filled in for them, nor taken in their own words', () => {
    expect(whyOf(form({ ticket: '12' }))).toBeUndefined()
    expect(whyOf(form({ reason: '' }))).toBeUndefined()
    expect(whyOf(form({ reason: 'she wrote from jan@mail' }))).toBeUndefined()
    expect(whyOf(form({ reason: 'incident', ticket: '1.5' }))).toBeUndefined()
  })
})
