import { describe, expect, it } from 'vitest'

import { localApiUrl, type DevEnvInfo } from './local-url'

const infoWith = (api: { url?: string; lanUrl?: string }): DevEnvInfo => ({
  environments: [
    {
      target: 'backend',
      mode: 'test',
      services: { api: { url: 'http://127.0.0.1:20001' } },
    },
    { target: 'backend', mode: 'dev', services: { api } },
  ],
})

describe('the local API the app talks to', () => {
  it('is the loopback address when the backend runs without --lan', () => {
    expect(localApiUrl(infoWith({ url: 'http://127.0.0.1:21221' }))).toBe(
      'http://127.0.0.1:21221'
    )
  })

  it('is the network address when the backend runs with --lan', () => {
    expect(
      localApiUrl(
        infoWith({
          url: 'http://127.0.0.1:21221',
          lanUrl: 'http://192.168.1.23:21221',
        })
      )
    ).toBe('http://192.168.1.23:21221')
  })

  it('is missing when the backend is not running', () => {
    expect(localApiUrl({ environments: [] })).toBeUndefined()
  })
})
