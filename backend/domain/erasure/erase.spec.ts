import { describe, expect, it } from 'vitest'

import type { Revoking } from '@/domain/contexts/providers'
import type { PostHogDeletion } from '@/domain/platform/posthog'

import { erase, type RowsErased } from './erase'

const recording = (
  revoking: Revoking,
  forgetting: PostHogDeletion = { outcome: 'deleted' },
  erased: RowsErased = 'erased'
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
    deleteRows: async ({ revokeLater }: { revokeLater: boolean }) => {
      steps.push(revokeLater ? 'delete rows, revoke later' : 'delete rows')
      return erased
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

  it('goes on without Intervals.icu, keeping what revokes the token later', async () => {
    const { ports, steps } = recording({ outcome: 'later' })

    expect(await erase(ports)).toEqual({ outcome: 'erased' })
    expect(steps).toEqual([
      'revoke',
      'forget person',
      'delete batches',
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

  it('waits on RevenueCat as long as it asks, when that kept the rows', async () => {
    const { ports } = recording({ outcome: 'revoked' }, undefined, {
      outcome: 'unavailable',
      retryAfterSeconds: 30,
    })

    expect(await erase(ports)).toEqual({
      outcome: 'unavailable',
      waitingOn: 'RevenueCat',
      retryAfterSeconds: 30,
    })
  })
})
