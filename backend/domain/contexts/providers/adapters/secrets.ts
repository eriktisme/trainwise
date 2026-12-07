import type { Secrets } from '../app/ports'
import type { Approval } from '../domain/approval'

const KEY = /^[0-9a-f]{64}$/i
const VERSION = 'v1'
const text = new TextEncoder()
const untext = new TextDecoder()

const bytesOfHex = (hex: string): Uint8Array<ArrayBuffer> =>
  Uint8Array.from(hex.match(/../g) ?? [], (pair) => Number.parseInt(pair, 16))

const base64url = (bytes: Uint8Array): string =>
  btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '')

const unbase64url = (value: string): Uint8Array<ArrayBuffer> =>
  Uint8Array.from(
    atob(value.replaceAll('-', '+').replaceAll('_', '/')),
    (character) => character.charCodeAt(0)
  )

// One HKDF key per purpose, so a sealed token can never pass for an approval; "v1." lets a later key be told apart.
export const webCryptoSecrets = async (keyHex: string): Promise<Secrets> => {
  if (!KEY.test(keyHex))
    throw new Error(
      'PROVIDER_TOKEN_KEY must be 32 bytes written as 64 hex characters.'
    )
  const base = await crypto.subtle.importKey(
    'raw',
    bytesOfHex(keyHex),
    'HKDF',
    false,
    ['deriveKey']
  )
  const derive = (purpose: string) =>
    crypto.subtle.deriveKey(
      {
        name: 'HKDF',
        hash: 'SHA-256',
        salt: new Uint8Array(32),
        info: text.encode(purpose),
      },
      base,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    )
  type Key = Awaited<ReturnType<typeof derive>>
  const tokenKey = await derive('trainwise provider access tokens')
  const approvalKey = await derive('trainwise provider approvals')

  const seal = async (key: Key, plain: string, bound: string) => {
    const iv = crypto.getRandomValues(new Uint8Array(12))
    const sealed = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv, additionalData: text.encode(bound) },
      key,
      text.encode(plain)
    )
    return `${VERSION}.${base64url(iv)}.${base64url(new Uint8Array(sealed))}`
  }

  const open = async (
    key: Key,
    sealed: string,
    bound: string
  ): Promise<string | undefined> => {
    const [version, iv, body] = sealed.split('.')
    if (version !== VERSION || iv === undefined || body === undefined)
      return undefined
    try {
      const plain = await crypto.subtle.decrypt(
        {
          name: 'AES-GCM',
          iv: unbase64url(iv),
          additionalData: text.encode(bound),
        },
        key,
        unbase64url(body)
      )
      return untext.decode(plain)
    } catch {
      return undefined
    }
  }

  return {
    newVerifier: () => base64url(crypto.getRandomValues(new Uint8Array(32))),
    challengeOf: async (verifier) =>
      base64url(
        new Uint8Array(
          await crypto.subtle.digest('SHA-256', text.encode(verifier))
        )
      ),
    sealToken: (token, athleteId) => seal(tokenKey, token, athleteId),
    openToken: async (sealed, athleteId) => {
      const token = await open(tokenKey, sealed, athleteId)
      if (token === undefined)
        throw new Error('A stored access token does not open with this key.')
      return token
    },
    sealApproval: (approval) =>
      seal(
        approvalKey,
        JSON.stringify({
          a: approval.athleteId,
          v: approval.verifier,
          t: approval.issuedAt.getTime(),
        }),
        'approval'
      ),
    openApproval: async (state): Promise<Approval | undefined> => {
      const plain = await open(approvalKey, state, 'approval')
      if (plain === undefined) return undefined
      const { a, v, t } = JSON.parse(plain) as {
        a: string
        v: string
        t: number
      }
      return { athleteId: a, verifier: v, issuedAt: new Date(t) }
    },
  }
}
