import type { Consent, ConsentAnswer, Consents } from '@repo/contracts'
import { describe, expect, it } from 'vitest'

import { answerConsent } from './consents'
import type { AthletesConsents } from './ports'

const inMemory = () => {
  const writes: { consent: Consent; answer: ConsentAnswer; at: Date }[] = []
  const stored: Consents = { healthData: null, coach: null, appUse: null }
  const port: AthletesConsents = {
    read: async () => stored,
    record: async (consent, answer, at) => {
      writes.push({ consent, answer, at })
      if (consent === 'coach') stored.coach = answer
    },
  }
  return { port, writes }
}

describe('answering a consent', () => {
  it('refuses withdrawing the health data agreement, which only deleting the account does', async () => {
    const { port, writes } = inMemory()

    const outcome = await answerConsent(
      port,
      { consent: 'health data', agreed: false, wording: 1 },
      new Date()
    )

    expect(outcome).toEqual({
      outcome: 'refused',
      reason: 'withdrawn by deleting the account',
    })
    expect(writes).toEqual([])
  })

  it('keeps when an answer was first given, when the same one arrives again', async () => {
    const { port, writes } = inMemory()
    const first = new Date('2026-12-17T08:00:00Z')

    await answerConsent(
      port,
      { consent: 'coach', agreed: true, wording: 1 },
      first
    )
    await answerConsent(
      port,
      { consent: 'coach', agreed: true, wording: 1 },
      new Date('2026-12-17T09:00:00Z')
    )

    expect(writes.map(({ at }) => at)).toEqual([first])
  })
})
