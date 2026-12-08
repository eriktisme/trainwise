import { describe, expect, it } from 'vitest'

import { equalBytes, isSharedSecret } from './secret'

const SECRET = 'a-long-random-value-the-owner-chose'

// Counts every byte read, so a comparison that stops at the first difference shows.
const counted = (bytes: number[], reads: { count: number }) =>
  new Proxy(bytes, {
    get: (target, property, receiver) => {
      if (typeof property === 'string' && /^\d+$/.test(property))
        reads.count += 1
      return Reflect.get(target, property, receiver)
    },
  })

describe('a shared secret', () => {
  it('matches only the exact secret', async () => {
    expect(await isSharedSecret(SECRET, SECRET)).toBe(true)
    expect(await isSharedSecret(`${SECRET}x`, SECRET)).toBe(false)
    expect(await isSharedSecret(SECRET.slice(1), SECRET)).toBe(false)
    expect(await isSharedSecret(undefined, SECRET)).toBe(false)
  })

  it('matches nothing while no secret is set', async () => {
    expect(await isSharedSecret('', '')).toBe(false)
  })

  it('reads every byte whether the first or the last one differs', () => {
    const secret = Array.from({ length: 32 }, (_, index) => index)
    const reads = (guess: number[]) => {
      const count = { count: 0 }
      equalBytes(counted(guess, count), counted(secret, count))
      return count.count
    }

    const wrongFirst = reads(secret.with(0, 255))
    const wrongLast = reads(secret.with(31, 255))

    expect(wrongFirst).toBe(wrongLast)
    expect(wrongFirst).toBe(64)
  })
})
