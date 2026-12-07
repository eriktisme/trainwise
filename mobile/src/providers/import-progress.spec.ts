import { describe, expect, it } from 'vitest'

import { describeImport } from './import-progress'

describe('describeImport', () => {
  it('counts the Activities in so far while the Import runs', () => {
    expect(describeImport({ status: 'running', activities: 1037 })).toEqual({
      kind: 'running',
      label: 'Bringing in your training: 1,037 Activities so far',
    })
    expect(describeImport({ status: 'running', activities: 1 })).toMatchObject({
      label: 'Bringing in your training: 1 Activity so far',
    })
  })

  it('says where the training comes from before the first page arrives', () => {
    expect(describeImport({ status: 'running', activities: 0 })).toMatchObject({
      label: 'Bringing in your training from Intervals.icu',
    })
  })

  it('disappears once the Import is done, or when there is none', () => {
    expect(describeImport({ status: 'done', activities: 412 })).toBeUndefined()
    expect(describeImport(undefined)).toBeUndefined()
  })

  it('says how far a failed Import got, and how to bring in the rest', () => {
    expect(describeImport({ status: 'failed', activities: 412 })).toMatchObject(
      {
        kind: 'failed',
        message: expect.stringContaining('412 Activities came in'),
      }
    )
  })
})
