import { startTestEnvironment } from '@evandam93/dev-env'
import { describe, expect, it } from 'vitest'

import { REHEARSED_AT, rehearse } from '@/tests/coach-eval/run'
import { SITUATIONS } from '@/tests/coach-eval/situations'
import { migratedDatabase } from '@/tests/database'

const emptyDatabase = async () =>
  migratedDatabase(
    await startTestEnvironment('backend', {
      without: ['api', 'jobs', 'intervals', 'console'],
    })
  )

// One situation is enough, and keeps the file inside its time budget.
const [situation] = SITUATIONS

describe('the Coach’s fingerprint', () => {
  it('changes once an Athlete’s message is worded differently, though the rehearsal sends the same', async () => {
    if (situation === undefined) throw new Error('No situation to rehearse.')
    const reworded = {
      ...situation,
      ask: (seeded: Parameters<typeof situation.ask>[0]) => {
        const asked = situation.ask(seeded)
        return { ...asked, message: `${asked.message} Thanks!` }
      },
    }

    expect(
      await rehearse(await emptyDatabase(), REHEARSED_AT, [reworded])
    ).not.toBe(await rehearse(await emptyDatabase(), REHEARSED_AT, [situation]))
  })
})
