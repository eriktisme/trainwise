import { describe, expect, it } from 'vitest'

import type { Revoking } from '@/domain/contexts/providers'
import type { PostHogDeletion } from '@/domain/platform/posthog'

import { erase } from './erase'

const recording = (
  revoking: Revoking,
  forgetting: PostHogDeletion = { outcome: 'deleted' }
) => {
  const steps: string[] = []
  const ports = {
    revoke: async () => {
      steps.push('revoke')
      return revoking
    },
    forgetPerson: async () => {
      steps.push('forget person')
      return forgetting
    },
    deleteBatches: async () => {
      steps.push('delete batches')
      return true
    },
    deleteRows: async () => {
      steps.push('delete rows')
      return 'erased' as const
    },
  }
  return { ports, steps }
}

describe('erasing an Athlete', () => {
  it('revokes the token before it deletes the rows that hold it', async () => {
    const { ports, steps } = recording({ outcome: 'revoked' })

    expect(await erase(ports)).toEqual({ outcome: 'erased' })
    expect(steps).toEqual([
      'revoke',
      'forget person',
      'delete batches',
      'delete rows',
    ])
  })

  it('deletes the rows when the token does not open', async () => {
    const { ports, steps } = recording({ outcome: 'unopenable' })

    expect(await erase(ports)).toEqual({ outcome: 'erased' })
    expect(steps).toEqual([
      'revoke',
      'forget person',
      'delete batches',
      'delete rows',
    ])
  })

  it('deletes nothing while Intervals.icu cannot revoke, so a retry still holds the token to revoke', async () => {
    const { ports, steps } = recording({
      outcome: 'unavailable',
      retryAfterSeconds: 60,
    })

    expect(await erase(ports)).toEqual({
      outcome: 'unavailable',
      waitingOn: 'Intervals.icu',
      retryAfterSeconds: 60,
    })
    expect(steps).toEqual(['revoke'])
  })

  it('deletes no row while PostHog cannot delete the person, so a retry still knows whose events to delete', async () => {
    const { ports, steps } = recording(
      { outcome: 'revoked' },
      { outcome: 'unavailable', retryAfterSeconds: 60 }
    )

    expect(await erase(ports)).toEqual({
      outcome: 'unavailable',
      waitingOn: 'PostHog',
      retryAfterSeconds: 60,
    })
    expect(steps).toEqual(['revoke', 'forget person'])
  })
})
