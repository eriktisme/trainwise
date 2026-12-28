import { describe, expect, it } from 'vitest'

import type { RevenueCatDeletion } from '@/domain/contexts/athletes'
import type { Revoking } from '@/domain/contexts/providers'
import type { PostHogDeletion } from '@/domain/platform/posthog'

import { erase } from './erase'

const recording = (
  revoking: Revoking,
  forgetting: PostHogDeletion = { outcome: 'deleted' },
  deleting: RevenueCatDeletion = { outcome: 'deleted' }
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
    deleteCustomer: async () => {
      steps.push('delete customer')
      return deleting
    },
    deleteRows: async ({ revokeLater }: { revokeLater: boolean }) => {
      steps.push(revokeLater ? 'delete rows, revoke later' : 'delete rows')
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
      'delete customer',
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
      'delete customer',
      'delete rows',
    ])
  })

  it('goes on without Intervals.icu, keeping what revokes the token later', async () => {
    const { ports, steps } = recording({ outcome: 'later' })

    expect(await erase(ports)).toEqual({ outcome: 'erased' })
    expect(steps).toEqual([
      'revoke',
      'forget person',
      'delete batches',
      'delete customer',
      'delete rows, revoke later',
    ])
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

  it('deletes no row while RevenueCat cannot delete the customer, so a retry still knows whose to delete', async () => {
    const { ports, steps } = recording({ outcome: 'revoked' }, undefined, {
      outcome: 'unavailable',
      retryAfterSeconds: 30,
    })

    expect(await erase(ports)).toEqual({
      outcome: 'unavailable',
      waitingOn: 'RevenueCat',
      retryAfterSeconds: 30,
    })
    expect(steps).not.toContain('delete rows')
  })
})
