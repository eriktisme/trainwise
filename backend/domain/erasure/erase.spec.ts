import { describe, expect, it } from 'vitest'

import type { Revoking } from '@/domain/contexts/providers'

import { erase } from './erase'

const recording = (revoking: Revoking) => {
  const steps: string[] = []
  const ports = {
    revoke: async () => {
      steps.push('revoke')
      return revoking
    },
    deleteRows: async () => {
      steps.push('delete rows')
      return true
    },
  }
  return { ports, steps }
}

describe('erasing an Athlete', () => {
  it('revokes the token before it deletes the rows that hold it', async () => {
    const { ports, steps } = recording({ outcome: 'revoked' })

    expect(await erase(ports)).toEqual({ outcome: 'erased' })
    expect(steps).toEqual(['revoke', 'delete rows'])
  })

  it('deletes the rows when the token does not open', async () => {
    const { ports, steps } = recording({ outcome: 'unopenable' })

    expect(await erase(ports)).toEqual({ outcome: 'erased' })
    expect(steps).toEqual(['revoke', 'delete rows'])
  })

  it('deletes nothing while Intervals.icu cannot revoke, so a retry still holds the token to revoke', async () => {
    const { ports, steps } = recording({
      outcome: 'unavailable',
      retryAfterSeconds: 60,
    })

    expect(await erase(ports)).toEqual({
      outcome: 'unavailable',
      retryAfterSeconds: 60,
    })
    expect(steps).toEqual(['revoke'])
  })
})
