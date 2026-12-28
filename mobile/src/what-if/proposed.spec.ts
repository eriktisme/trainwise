import { expect, it } from 'vitest'

import { refusedScenarioFor } from './proposed'

const ID = '01a1b2c3-0000-7000-8000-000000000001'

it.each([
  ['scenario too large', 'too large'],
  ['subscription ended', 'no access'],
  ['free time ended', 'no access'],
  ['no such workout', 'plan changed'],
])('says why a what-if refused as %s made no Proposal', (reason, why) => {
  const change = { kind: 'another-strength' }
  const row = { id: 'outbox', payload: { id: ID, change }, reason }

  expect(refusedScenarioFor([row], ID)?.why).toBe(why)
})
