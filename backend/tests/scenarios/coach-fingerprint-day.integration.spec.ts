import { startTestEnvironment } from '@evandam93/dev-env'
import { describe, expect, it } from 'vitest'

import { REHEARSED_AT, rehearse } from '@/tests/coach-eval/run'
import { migratedDatabase } from '@/tests/database'

const YEAR_MS = 365 * 86_400_000

describe('the Coach’s fingerprint', () => {
  it('holds only the rehearsal’s day, never the real one', async () => {
    // Far from the real day, so an answer that read the real clock, such as Postgres's now(), would name it.
    const rehearsed = await rehearse(
      await migratedDatabase(
        await startTestEnvironment('backend', {
          without: ['api', 'jobs', 'intervals', 'console'],
        })
      ),
      REHEARSED_AT - 3 * YEAR_MS
    )

    expect(rehearsed).not.toContain(new Date().toISOString().slice(0, 10))
  })
})
