import { describe, expect, it } from 'vitest'

import { scramVerifier } from './scram-verifier'

// What Postgres 17 stored for this password, read from pg_authid.
const FROM_POSTGRES =
  'SCRAM-SHA-256$4096:jlwIaYjmz9TUqUs0gK/Teg==$ggHybLiT1XjcZYw9oYG/Q5AsMikmWuu81JICNNUnnqw=:G9R5qTwizRflzAV9d6OqAW5NtBbql/i9oN60ABguW+U='

describe('scramVerifier', () => {
  it('matches what Postgres stores for the same password and salt', () => {
    const salt = Buffer.from('jlwIaYjmz9TUqUs0gK/Teg==', 'base64')

    expect(scramVerifier('pencil-0123456789abcdef', salt)).toBe(FROM_POSTGRES)
  })
})
