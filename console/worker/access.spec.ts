import {
  createLocalJWKSet,
  exportJWK,
  generateKeyPair,
  SignJWT,
  type JWTVerifyGetKey,
} from 'jose'
import { beforeAll, describe, expect, it } from 'vitest'

import { operatorOf } from './access'

const SETTINGS = {
  teamDomain: 'team.cloudflareaccess.com',
  audience: 'console-aud',
}

let keys: JWTVerifyGetKey
let teamKey: CryptoKey
let otherKey: CryptoKey

beforeAll(async () => {
  const team = await generateKeyPair('RS256')
  teamKey = team.privateKey
  otherKey = (await generateKeyPair('RS256')).privateKey
  keys = createLocalJWKSet({
    keys: [{ ...(await exportJWK(team.publicKey)), alg: 'RS256', kid: 'team' }],
  })
})

const token = (
  claims: { aud?: string; iss?: string; exp?: string },
  key = teamKey
) =>
  new SignJWT({ email: 'owner@example.com' })
    .setProtectedHeader({ alg: 'RS256', kid: 'team' })
    .setIssuer(claims.iss ?? `https://${SETTINGS.teamDomain}`)
    .setAudience(claims.aud ?? SETTINGS.audience)
    .setIssuedAt()
    .setExpirationTime(claims.exp ?? '5m')
    .sign(key)

const request = (jwt?: string) =>
  new Request('https://console.example.com/', {
    headers: jwt === undefined ? {} : { 'Cf-Access-Jwt-Assertion': jwt },
  })

describe('the operator Access let in', () => {
  it('is the email in a token the team signed for the console', async () => {
    expect(await operatorOf(request(await token({})), SETTINGS, keys)).toBe(
      'owner@example.com'
    )
  })

  it('is no one without a token', async () => {
    expect(await operatorOf(request(), SETTINGS, keys)).toBeUndefined()
  })

  it('is no one for a token meant for another application', async () => {
    const jwt = await token({ aud: 'another-app' })
    expect(await operatorOf(request(jwt), SETTINGS, keys)).toBeUndefined()
  })

  it('is no one for a token from another team', async () => {
    const jwt = await token({ iss: 'https://other.cloudflareaccess.com' })
    expect(await operatorOf(request(jwt), SETTINGS, keys)).toBeUndefined()
  })

  it('is no one for a token signed with a key the team does not publish', async () => {
    const jwt = await token({}, otherKey)
    expect(await operatorOf(request(jwt), SETTINGS, keys)).toBeUndefined()
  })

  it('is no one once the token has expired', async () => {
    const jwt = await token({ exp: '-1m' })
    expect(await operatorOf(request(jwt), SETTINGS, keys)).toBeUndefined()
  })
})
