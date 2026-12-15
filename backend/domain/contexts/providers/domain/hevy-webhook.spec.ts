import { describe, expect, it } from 'vitest'

import { hevySignatureOf } from '@/tests/fake-intervals/hevy'

import { isFromHevy } from './hevy-webhook'

const SECRET = 'client-secret'
const BODY = '{"type":"workout.created","workoutId":"w1","userId":"u1"}'

describe('a Hevy webhook', () => {
  it('is taken only with the signature of its exact body under the client secret', async () => {
    const signature = await hevySignatureOf(BODY, SECRET)
    expect(await isFromHevy(BODY, signature, SECRET)).toBe(true)
    expect(await isFromHevy(BODY.replace('u1', 'u2'), signature, SECRET)).toBe(
      false
    )
    expect(
      await isFromHevy(BODY, await hevySignatureOf(BODY, 'other'), SECRET)
    ).toBe(false)
    expect(await isFromHevy(BODY, undefined, SECRET)).toBe(false)
    expect(await isFromHevy(BODY, signature, '')).toBe(false)
  })
})
