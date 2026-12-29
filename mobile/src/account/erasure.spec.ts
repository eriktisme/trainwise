import { describe, expect, it } from 'vitest'

import type { ApiResult } from '@/api/client'
import type { NoAnswer } from '@/api/status'

import {
  type ErasingPorts,
  nextErasing,
  settleErasure,
  wasErased,
} from './erasure'

const ports = (
  answer: ApiResult<unknown>,
  {
    notReached,
    begun = false,
    userGone = false,
  }: { notReached?: NoAnswer; begun?: boolean; userGone?: boolean } = {}
): ErasingPorts & { readonly sent: string[] } => {
  const sent: string[] = []
  return {
    sent,
    whyNotReached: async () => notReached,
    begun: () => begun,
    begin: () => {
      sent.push('stop syncing')
    },
    erase: async () => {
      sent.push('DELETE /v1/me')
      return answer
    },
    userGone: async () => userGone,
    finish: async () => {
      sent.push('sign out and delete the phone file')
    },
    keep: () => {
      sent.push('sync again')
    },
  }
}

const ERASED: ApiResult<unknown> = { ok: true, data: { status: 'erased' } }

describe('deleting the account', () => {
  it('sends nothing when the Athlete keeps their account, and syncs again', async () => {
    const phone = ports(ERASED)

    expect(await nextErasing(phone, 'cancel')).toEqual({ step: 'start' })
    expect(phone.sent).toEqual(['sync again'])
  })

  it('stops syncing before it sends, and signs out and deletes the phone file only once TrainWise has erased the account', async () => {
    const phone = ports(ERASED)

    expect(await nextErasing(phone, 'erase')).toEqual({ step: 'erased' })
    expect(phone.sent).toEqual([
      'stop syncing',
      'DELETE /v1/me',
      'sign out and delete the phone file',
    ])
  })

  it('sends nothing without a connection, and says it needs one', async () => {
    const phone = ports(ERASED, { notReached: 'offline' })

    expect(await nextErasing(phone, 'erase')).toEqual({
      step: 'failed',
      reason: 'offline',
    })
    expect(phone.sent).toEqual([])
  })

  it('never says nothing was deleted once a try was sent and its answer got lost', async () => {
    const unsure = { step: 'failed', reason: 'unsure' }

    expect(
      await nextErasing(ports({ ok: false, reason: 'unreachable' }), 'erase')
    ).toEqual(unsure)
    expect(
      await nextErasing(
        ports(ERASED, { notReached: 'unreachable', begun: true }),
        'erase'
      )
    ).toEqual(unsure)
  })

  it('keeps the account on the phone when TrainWise could not finish, saying when to try again', async () => {
    const phone = ports({
      ok: false,
      reason: 'failed',
      status: 503,
      retryAfterSeconds: 30,
    })

    expect(await nextErasing(phone, 'erase')).toEqual({
      step: 'failed',
      reason: 'unavailable',
      retryAfterSeconds: 30,
    })
    expect(phone.sent).toEqual(['stop syncing', 'DELETE /v1/me'])
  })

  it('keeps the phone file when it is signed out but Clerk still has the User, since nothing may be erased', async () => {
    const phone = ports({ ok: false, reason: 'signed out', status: 401 })

    expect(await nextErasing(phone, 'erase')).toEqual({
      step: 'failed',
      reason: 'unavailable',
    })
    expect(phone.sent).toEqual(['stop syncing', 'DELETE /v1/me'])
  })

  it('finishes when it is signed out because Clerk already deleted the User, on a try whose answer was lost', async () => {
    const phone = ports({ ok: false, reason: 'signed out' }, { userGone: true })

    expect(await nextErasing(phone, 'erase')).toEqual({ step: 'erased' })
  })

  it('says a made-up athlete is never deleted this way, and syncs again', async () => {
    const phone = ports({ ok: false, reason: 'rejected', status: 403 })

    expect(await nextErasing(phone, 'erase')).toEqual({
      step: 'failed',
      reason: 'synthetic',
    })
    expect(phone.sent).toEqual(['stop syncing', 'DELETE /v1/me', 'sync again'])
  })

  it('counts any other refusal as not finished, not as a made-up athlete', async () => {
    const phone = ports({ ok: false, reason: 'rejected', status: 422 })

    expect(await nextErasing(phone, 'erase')).toEqual({
      step: 'failed',
      reason: 'unavailable',
    })
  })
})

const marked = (erasing: string | null) => {
  const forgotten: string[] = []
  let left = erasing
  return {
    forgotten,
    left: () => left,
    marker: {
      erasing: () => left,
      forget: (userId: string) => {
        forgotten.push(userId)
      },
      clear: () => {
        left = null
      },
    },
  }
}

describe('an erasure whose answer never came', () => {
  it('forgets the phone file and says the account is deleted once that User has no session', () => {
    const phone = marked('user_a')

    settleErasure(phone.marker, null)

    expect(phone.forgotten).toEqual(['user_a'])
    expect(phone.left()).toBeNull()
    expect(wasErased()).toBe(true)
  })

  it('keeps the file while that User is still signed in, so they can try again', () => {
    const phone = marked('user_a')

    settleErasure(phone.marker, 'user_a')

    expect(phone.forgotten).toEqual([])
    expect(phone.left()).toBe('user_a')
  })

  it('stops saying an account was deleted once someone signs in', () => {
    settleErasure(marked('user_a').marker, null)

    settleErasure(marked(null).marker, 'user_b')

    expect(wasErased()).toBe(false)
  })
})
