import { describe, expect, it } from 'vitest'

import { afterRefresh, cameBack } from './refresh'

interface State {
  readonly status: string
  readonly connectedAt?: string
  readonly lostAt?: string
}

const connected: State = {
  status: 'connected',
  connectedAt: '2027-01-12T18:00:00Z',
}
const lost: State = {
  ...connected,
  status: 'lost',
  lostAt: '2027-01-13T07:00:00Z',
}
const unknown: State = { status: 'unknown' }

describe('a quiet refresh of the Intervals.icu connection', () => {
  it('shows a Connection lost while the app was away', () => {
    expect(afterRefresh(connected, lost, false)).toBe(lost)
  })

  it('is dropped once connecting or disconnecting overtook it', () => {
    expect(afterRefresh(connected, lost, true)).toBeUndefined()
  })

  it('keeps what is known over no answer, and changes nothing for the same answer', () => {
    expect(afterRefresh(connected, unknown, false)).toBeUndefined()
    expect(afterRefresh(connected, { ...connected }, false)).toBeUndefined()
  })

  it('runs on coming back from the background, not after a sheet covered the app', () => {
    expect(cameBack('background', 'active')).toBe(true)
    expect(cameBack('inactive', 'active')).toBe(false)
  })
})
