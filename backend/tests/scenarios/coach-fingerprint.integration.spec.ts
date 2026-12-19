import { startTestEnvironment } from '@evandam93/dev-env'
import { beforeAll, describe, expect, it } from 'vitest'

import { rehearsedFingerprint } from '@/tests/coach-eval/run'
import { migratedDatabase } from '@/tests/database'

// Each rehearsal on empty data, as a run of the eval starts.
const emptyDatabase = async () =>
  migratedDatabase(
    await startTestEnvironment('backend', {
      without: ['api', 'jobs', 'intervals'],
    })
  )

let first: string

beforeAll(async () => {
  first = await rehearsedFingerprint(await emptyDatabase())
})

describe('the Coach’s fingerprint', () => {
  it('names the same Coach in every rehearsal, whenever it runs, since it hashes what the Coach is sent rather than its code', async () => {
    expect(await rehearsedFingerprint(await emptyDatabase())).toBe(first)
  })
})
