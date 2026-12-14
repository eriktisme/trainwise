import { startTestEnvironment } from '@evandam93/dev-env'
import { beforeAll, describe, expect, it, vi } from 'vitest'

import { readAccepted } from '@/tests/coach-eval/accepted'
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
  it('names the same Coach in every rehearsal, whenever it runs, since it hashes what the tools answer rather than their code', async () => {
    expect(await rehearsedFingerprint(await emptyDatabase())).toBe(first)
  })

  it('names another Coach once a tool answers differently', async () => {
    vi.resetModules()
    vi.doMock('@/domain/contexts/coaching/domain/condition', () => ({
      conditionAt: () => ({ fitness: 1, fatigue: 2, form: -1 }),
    }))
    const changed = await import('@/tests/coach-eval/run')

    expect(await changed.rehearsedFingerprint(await emptyDatabase())).not.toBe(
      first
    )
    vi.doUnmock('@/domain/contexts/coaching/domain/condition')
  })

  const accepted = readAccepted()
  it.skipIf(accepted === null)(
    'was accepted for the Coach as it is, so a change to what it is given runs the eval again',
    () => {
      expect(accepted?.fingerprint).toBe(first)
    }
  )
})
