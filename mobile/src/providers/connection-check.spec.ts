import { describe, expect, it, vi } from 'vitest'

import { connectionCheck, type Unknown } from './connection-check'

type Answer = { readonly status: 'checking' | 'connected' | 'not connected' }

const UNREACHABLE: Unknown = { status: 'unknown', why: 'unreachable' }

const checked = async (...answers: readonly (Answer | Unknown)[]) => {
  const left = [...answers]
  const ask = vi.fn(async () => left.shift() ?? UNREACHABLE)
  const check = connectionCheck<Answer>({
    checking: { status: 'checking' },
    ask,
  })
  check.start('session')
  await Promise.resolve()
  await Promise.resolve()
  return { check, ask, now: () => check.current('session').status }
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0))

describe('whether a Provider is connected', () => {
  it('fills in by itself once TrainWise answers again, and is then left alone', async () => {
    const { check, ask, now } = await checked(UNREACHABLE, {
      status: 'connected',
    })
    expect(now()).toBe('unknown')

    check.reached()
    await settle()
    check.reached()
    await settle()

    expect(now()).toBe('connected')
    expect(ask).toHaveBeenCalledTimes(2)
  })

  it('asks again after an action whose answer got lost, since it may have been done', async () => {
    const { check, now } = await checked(
      { status: 'not connected' },
      { status: 'connected' }
    )

    check.doubt()
    check.reached()
    await settle()

    expect(now()).toBe('connected')
  })
})
