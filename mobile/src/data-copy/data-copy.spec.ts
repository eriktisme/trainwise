import { DATA_COPY_END } from '@repo/contracts'
import { describe, expect, it } from 'vitest'

import { type CopyPorts, shareDataCopy } from './data-copy'

const phone = (
  pieces: readonly string[],
  over: Partial<CopyPorts> = {}
): CopyPorts & { readonly did: string[] } => {
  const did: string[] = []
  return {
    did,
    receive: async (onBytes) => {
      for (const piece of pieces) onBytes(new TextEncoder().encode(piece))
      return { ok: true }
    },
    write: () => {
      did.push('write')
    },
    share: async () => {
      did.push('share')
    },
    remove: () => {
      did.push('remove')
    },
    ...over,
  }
}

describe('downloading everything', () => {
  it('shares a whole copy, however its ending was cut into pieces, then removes the file', async () => {
    const whole = phone([
      '{"version":1,',
      DATA_COPY_END.slice(0, 5),
      DATA_COPY_END.slice(5),
    ])

    expect(await shareDataCopy(whole)).toBeUndefined()
    expect(whole.did).toEqual(['write', 'write', 'write', 'share', 'remove'])
  })

  it('never shares a copy that was cut short, and removes what arrived', async () => {
    const quiet = phone(['{"version":1,'])
    const broken = phone([], {
      receive: async (onBytes) => {
        onBytes(new Uint8Array([123]))
        return { ok: false, reason: 'offline' }
      },
    })

    expect(await shareDataCopy(quiet)).toBe('failed')
    expect(await shareDataCopy(broken)).toBe('failed')
    expect(quiet.did).toEqual(['write', 'remove'])
    expect(broken.did).toEqual(['write', 'remove'])
  })

  it('removes the file when the share sheet fails', async () => {
    const stuck = phone([DATA_COPY_END], {
      share: () => Promise.reject(new Error('no share sheet')),
    })

    expect(await shareDataCopy(stuck)).toBe('failed')
    expect(stuck.did).toEqual(['write', 'remove'])
  })

  it('tells no answer from a budget spent and from TrainWise failing', async () => {
    const answers = (
      [
        'offline',
        'unreachable',
        'rate limited',
        'failed',
        'signed out',
      ] as const
    ).map((reason) =>
      shareDataCopy(phone([], { receive: async () => ({ ok: false, reason }) }))
    )

    expect(await Promise.all(answers)).toEqual([
      'offline',
      'unreachable',
      'too many',
      'failed',
      'failed',
    ])
  })
})
