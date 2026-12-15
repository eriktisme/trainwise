import { describe, expect, it } from 'vitest'

import type { ChosenSport, SportsChoice } from '../domain/chosen-sports'
import { chooseSports } from './chosen-sports'
import type { AthletesChosenSports } from './ports'

const inMemory = () => {
  const writes: SportsChoice[] = []
  const port: AthletesChosenSports = {
    read: async () => writes.at(-1),
    set: async (choice) => {
      writes.push(choice)
    },
  }
  return { port, writes }
}

describe('choosing Sports', () => {
  it('keeps them in one order, and replaces them as a whole', async () => {
    const { port } = inMemory()

    await chooseSports(port, ['strength', 'cycling', 'running'])
    expect((await port.read())?.sports).toEqual([
      'running',
      'cycling',
      'strength',
    ])
    const changed = await chooseSports(port, ['cycling'])

    expect(changed).toEqual({ outcome: 'accepted' })
    expect((await port.read())?.sports).toEqual(['cycling'])
  })

  it('writes nothing when the same Sports arrive again, in any order', async () => {
    const { port, writes } = inMemory()

    await chooseSports(port, ['running', 'strength'])
    const repeated = await chooseSports(port, ['strength', 'running'])

    expect(repeated).toEqual({ outcome: 'accepted' })
    expect(writes).toEqual([
      { sports: ['running', 'strength'], strengthFocus: 'lower body' },
    ])
  })

  it('keeps the Strength Focus when an older app sends none, and changes it when one arrives', async () => {
    const { port } = inMemory()

    await chooseSports(port, ['running', 'strength'], 'full body')
    await chooseSports(port, ['running', 'cycling', 'strength'])
    expect((await port.read())?.strengthFocus).toBe('full body')
    await chooseSports(port, ['running', 'cycling', 'strength'], 'lower body')

    expect(await port.read()).toEqual({
      sports: ['running', 'cycling', 'strength'],
      strengthFocus: 'lower body',
    })
  })

  it.each<[string, ChosenSport[], string]>([
    ['nothing', [], 'no endurance sport'],
    ['strength alone', ['strength'], 'no endurance sport'],
    ['a Sport twice', ['running', 'running'], 'sport listed twice'],
  ])('refuses %s', async (_, sports, reason) => {
    const { port, writes } = inMemory()

    expect(await chooseSports(port, sports)).toEqual({
      outcome: 'refused',
      reason,
    })
    expect(writes).toEqual([])
  })
})
