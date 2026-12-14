import { describe, expect, it } from 'vitest'

import { rememberedPerTransaction } from './remembered'

const scopeIn = (tx: object, athleteId = 'athlete') => ({ tx, athleteId })

describe('a read remembered per transaction', () => {
  it('reads the database once in a transaction, and again in the next one', async () => {
    const remembered = rememberedPerTransaction<number>()
    let reads = 0
    const read = async () => ++reads
    const first = scopeIn({})
    const next = scopeIn({})

    expect(await remembered.read(first, read)).toBe(1)
    expect(await remembered.read(first, read)).toBe(1)
    expect(await remembered.read(next, read)).toBe(2)
  })

  it('reads again after a change in a savepoint, which is another transaction object', async () => {
    const remembered = rememberedPerTransaction<number>()
    let reads = 0
    const read = async () => ++reads
    const outer = scopeIn({})

    await remembered.read(outer, read)
    remembered.forget('athlete')

    expect(await remembered.read(outer, read)).toBe(2)
  })

  it("keeps one Athlete's read when another Athlete's changes", async () => {
    const remembered = rememberedPerTransaction<number>()
    let reads = 0
    const read = async () => ++reads
    const tx = {}

    await remembered.read(scopeIn(tx, 'one'), read)
    remembered.forget('other')

    expect(await remembered.read(scopeIn(tx, 'one'), read)).toBe(1)
  })
})
