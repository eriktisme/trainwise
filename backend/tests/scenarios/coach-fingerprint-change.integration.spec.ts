import { startTestEnvironment } from '@evandam93/dev-env'
import { describe, expect, it, vi } from 'vitest'

import { rehearse } from '@/tests/coach-eval/run'
import { SITUATIONS } from '@/tests/coach-eval/situations'
import { migratedDatabase } from '@/tests/database'

// A file apart from the other fingerprint specs, so each keeps to the time budget.
const emptyDatabase = async () =>
  migratedDatabase(
    await startTestEnvironment('backend', {
      without: ['api', 'jobs', 'intervals', 'console'],
    })
  )

// One situation whose tools answer with durations is enough to see the change, and keeps the spec quick.
const durations = SITUATIONS.filter(({ key }) => key === 'a hard Week')

describe('the Coach’s fingerprint', () => {
  it('changes once a tool answers differently, such as writing a duration another way', async () => {
    const rehearsed = await rehearse(
      await emptyDatabase(),
      undefined,
      durations
    )

    vi.resetModules()
    vi.doMock('@repo/contracts', async (original) => ({
      ...(await original<object>()),
      formatDuration: (seconds: number) => `${seconds} s`,
    }))
    try {
      const changed = await import('@/tests/coach-eval/run')
      expect(
        await changed.rehearse(await emptyDatabase(), undefined, durations)
      ).not.toBe(rehearsed)
    } finally {
      vi.doUnmock('@repo/contracts')
    }
  })
})
