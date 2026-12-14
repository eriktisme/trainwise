import { startTestEnvironment } from '@evandam93/dev-env'
import { describe, expect, it, vi } from 'vitest'

import { REHEARSED_AT, rehearse } from '@/tests/coach-eval/run'
import { migratedDatabase } from '@/tests/database'

// A file apart from the other fingerprint spec, so each keeps to the time budget.
const emptyDatabase = async () =>
  migratedDatabase(
    await startTestEnvironment('backend', {
      without: ['api', 'jobs', 'intervals'],
    })
  )

const YEAR_MS = 365 * 86_400_000

// Far from the real day, so an answer that read the real clock, such as Postgres's now(), would name it.
const elsewhen = REHEARSED_AT - 3 * YEAR_MS
const realDay = new Date().toISOString().slice(0, 10)

describe('the Coach’s fingerprint', () => {
  it('holds only the rehearsal’s day, never the real one, and changes once a tool answers differently, such as writing a duration another way', async () => {
    const rehearsed = await rehearse(await emptyDatabase(), elsewhen)
    expect(rehearsed).not.toContain(realDay)

    vi.resetModules()
    vi.doMock('@repo/contracts', async (original) => ({
      ...(await original<object>()),
      formatDuration: (seconds: number) => `${seconds} s`,
    }))
    try {
      const changed = await import('@/tests/coach-eval/run')
      expect(await changed.rehearse(await emptyDatabase(), elsewhen)).not.toBe(
        rehearsed
      )
    } finally {
      vi.doUnmock('@repo/contracts')
    }
  })
})
