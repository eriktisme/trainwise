import { describe, expect, it } from 'vitest'

import { connectionsValue } from './connections'

const connected = { status: 'connected' }
const lost = { status: 'lost' }
const none = { status: 'not connected' }

describe('connectionsValue', () => {
  it('counts Apple Health turned on as connected', () => {
    expect(connectionsValue(connected, none, { status: 'on' })).toBe(
      '2 connected'
    )
  })

  it('says a lost Connection before the ones that work', () => {
    expect(connectionsValue(connected, lost, { status: 'on' })).toBe('1 lost')
  })

  it('says nothing before TrainWise answers', () => {
    expect(
      connectionsValue(
        { status: 'checking' },
        { status: 'checking' },
        {
          status: 'unavailable',
        }
      )
    ).toBeUndefined()
  })
})
