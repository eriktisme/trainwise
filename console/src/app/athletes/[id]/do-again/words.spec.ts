import type { AccessCheck, AthleteChecks } from '@repo/contracts'
import { describe, expect, it } from 'vitest'

import { changeOf, outcomeWords } from './words'

const NO_ANSWER = { outcome: 'could not check', why: 'failed' } as const

const PAID: AccessCheck = {
  outcome: 'pass',
  kind: 'paid',
  store: 'app store',
  endsAt: '2026-12-20T14:02:00.000Z',
  renews: true,
  renewalDue: false,
}

const withAccess = (access: AccessCheck): AthleteChecks => ({
  coach: NO_ANSWER,
  activities: NO_ANSWER,
  delivery: NO_ANSWER,
  plan: NO_ANSWER,
  access,
})

const ENDED = withAccess({
  ...PAID,
  outcome: 'fail',
  kind: null,
  renews: false,
  renewalDue: false,
})

describe('what doing something again says', () => {
  it('is never that it finished while it may still run', () => {
    const running = { outcome: 'running', alreadyAsked: false, checks: ENDED }

    expect(outcomeWords({ ...running, outcome: 'running' })).toMatch(
      /not finished/
    )
    expect(
      outcomeWords({ ...running, outcome: 'running', alreadyAsked: true })
    ).toMatch(/not finished/)
  })

  it('is what its own check says now against before, with only the evidence that is new', () => {
    expect(changeOf('access', withAccess(PAID), ENDED)).toEqual({
      check: 'The check on Access fails now, and passed before.',
      fresh: [expect.stringMatching(/^Their subscription ended 20 Dec 2026/)],
    })
    expect(changeOf('access', ENDED, ENDED)).toEqual({
      check: 'The check on Access still fails.',
      fresh: [],
    })
  })
})
