import { describe, expect, it } from 'vitest'

import { webCryptoSecrets } from './secrets'

const ATHLETE = '01a24f65-eb1b-7129-9456-831b75cb23b9'
const ANOTHER = '01a24f65-eb1b-7129-9456-831b75cb23c0'

describe('a sealed access token', () => {
  it('opens only for the Athlete it was sealed for', async () => {
    const secrets = await webCryptoSecrets('ab'.repeat(32))
    const sealed = await secrets.sealToken('fake-token-1', ATHLETE)

    await expect(secrets.openToken(sealed, ATHLETE)).resolves.toBe(
      'fake-token-1'
    )
    await expect(secrets.openToken(sealed, ANOTHER)).rejects.toThrow(
      'does not open'
    )
  })

  it('does not open with another key', async () => {
    const sealed = await (
      await webCryptoSecrets('ab'.repeat(32))
    ).sealToken('fake-token-1', ATHLETE)

    await expect(
      (await webCryptoSecrets('cd'.repeat(32))).openToken(sealed, ATHLETE)
    ).rejects.toThrow('does not open')
  })

  it('cannot be passed off as an approval', async () => {
    const secrets = await webCryptoSecrets('ab'.repeat(32))
    const sealed = await secrets.sealToken(
      '{"a":"x","v":"y","t":1}',
      'approval'
    )

    expect(await secrets.openApproval(sealed)).toBeUndefined()
  })
})
