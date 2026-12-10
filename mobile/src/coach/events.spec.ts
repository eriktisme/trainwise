import { describe, expect, it } from 'vitest'

import { readEvents } from './events'

describe('the Coach’s stream', () => {
  it('reads each complete event, keeps a half-arrived one for later, and skips one it does not know', () => {
    const first = readEvents(
      'data: {"type":"working"}\n\ndata: {"type":"tool","name":"week"}\n\ndata: {"type":"later"}\n\ndata: {"type":"text","te'
    )
    const second = readEvents(`${first.rest}xt":"Today is"}\n\n`)

    expect(first.events).toEqual([
      { type: 'working' },
      { type: 'tool', name: 'week' },
    ])
    expect(second).toEqual({
      events: [{ type: 'text', text: 'Today is' }],
      rest: '',
    })
  })
})
