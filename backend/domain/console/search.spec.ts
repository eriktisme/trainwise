import { describe, expect, it } from 'vitest'

import { searchAthlete, type SearchPorts } from './search'

// No User here has an Athlete; finding one is console-search.integration.spec.ts's to prove.
const search = async (
  typed: string,
  user:
    | Awaited<ReturnType<SearchPorts['userByEmail']>>
    | ReturnType<SearchPorts['userByEmail']>,
  lines: null[] = []
) => {
  const answer = await searchAthlete(
    {
      userByEmail: async () => user,
      look: async () => undefined,
      foundNoOne: async () => void lines.push(null),
    },
    typed
  )
  return { answer, lines }
}

describe('searching for an Athlete', () => {
  it('finds no one, with one audit line, for a User who never became an Athlete, or a ticket, as there are none yet', async () => {
    const user = { outcome: 'found', userId: 'user_a' } as const
    const noOne = { answer: { outcome: 'not found' }, lines: [null] }
    expect(await search('runner@example.com', user)).toEqual(noOne)
    expect(await search('#1042', user)).toEqual(noOne)
  })

  it('never says there is no Athlete when Clerk cannot be reached', async () => {
    expect(
      await search('runner@example.com', { outcome: 'unavailable' })
    ).toEqual({ answer: { outcome: 'unavailable' }, lines: [null] })
  })

  it('looks no one up, so writes no line, for a name or part of an id', async () => {
    expect(await search('Runner', { outcome: 'no user' })).toEqual({
      answer: { outcome: 'not a query' },
      lines: [],
    })
  })

  it('writes its line when the lookup at Clerk fails too', async () => {
    const lines: null[] = []
    const failed = Promise.reject(new Error('two Users'))
    await expect(search('runner@example.com', failed, lines)).rejects.toThrow(
      'two Users'
    )
    expect(lines).toEqual([null])
  })
})
