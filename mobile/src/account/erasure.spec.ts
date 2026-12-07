import { describe, expect, it } from 'vitest'

import type { ApiResult } from '@/api/client'

import { type ErasingPorts, nextErasing } from './erasure'

const ports = (
  answer: ApiResult<unknown>,
  online = true
): ErasingPorts & { readonly sent: string[] } => {
  const sent: string[] = []
  return {
    sent,
    online: async () => online,
    erase: async () => {
      sent.push('DELETE /v1/me')
      return answer
    },
    finish: async () => {
      sent.push('sign out and delete the phone file')
    },
  }
}

const ERASED: ApiResult<unknown> = { ok: true, data: { status: 'erased' } }

describe('deleting the account', () => {
  it('asks a second time before it sends anything', async () => {
    const phone = ports(ERASED)

    expect(await nextErasing(phone, 'ask')).toEqual({ step: 'confirm' })
    expect(await nextErasing(phone, 'cancel')).toEqual({ step: 'start' })
    expect(phone.sent).toEqual([])
  })

  it('signs out and deletes the phone file only once TrainWise has erased the account', async () => {
    const phone = ports(ERASED)

    expect(await nextErasing(phone, 'erase')).toEqual({ step: 'erased' })
    expect(phone.sent).toEqual([
      'DELETE /v1/me',
      'sign out and delete the phone file',
    ])
  })

  it('sends nothing without a connection, and says it needs one', async () => {
    const phone = ports(ERASED, false)

    expect(await nextErasing(phone, 'erase')).toEqual({
      step: 'failed',
      reason: 'offline',
    })
    expect(phone.sent).toEqual([])
  })

  it('keeps the account on the phone when TrainWise could not finish, so trying again does', async () => {
    const phone = ports({ ok: false, reason: 'failed' })

    expect(await nextErasing(phone, 'erase')).toEqual({
      step: 'failed',
      reason: 'unavailable',
    })
    expect(phone.sent).toEqual(['DELETE /v1/me'])
  })

  it('says a made-up athlete is never deleted this way', async () => {
    const phone = ports({ ok: false, reason: 'rejected' })

    expect(await nextErasing(phone, 'erase')).toEqual({
      step: 'failed',
      reason: 'synthetic',
    })
    expect(phone.sent).toEqual(['DELETE /v1/me'])
  })
})
