import { startTestEnvironment } from '@evandam93/dev-env'
import { describe, expect, it } from 'vitest'

import { migratedDatabase } from '@/tests/database'

import { situationsOf, twoFingerprints } from './coach-fingerprint'

describe('the Coach’s fingerprint', () => {
  it('names the same Coach in every rehearsal of the other Athletes’ situations, whenever it runs, since it hashes what the Coach is sent rather than its code', async () => {
    const [first, second] = await twoFingerprints(
      await migratedDatabase(
        await startTestEnvironment('backend', {
          without: ['api', 'jobs', 'intervals', 'console'],
        })
      ),
      situationsOf('second')
    )

    expect(second).toBe(first)
  })
})
