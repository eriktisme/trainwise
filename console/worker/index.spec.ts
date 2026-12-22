import { beforeEach, describe, expect, it, vi } from 'vitest'

import { operatorOf } from './access'
import worker from './index'

vi.mock('./access')
// vinext answers 404 for its own built files, as it does in the deployed Worker.
vi.mock('vinext/server/fetch-handler', () => ({
  default: { fetch: async () => new Response(null, { status: 404 }) },
}))

const stylesheet = () =>
  worker.fetch(
    new Request('https://console.example.com/_next/static/css/a.css'),
    {
      ACCESS_TEAM_DOMAIN: 'team.cloudflareaccess.com',
      ACCESS_AUD: 'console-aud',
      ASSETS: {
        fetch: async () =>
          new Response('body{}', {
            headers: { 'Cache-Control': 'public, max-age=0' },
          }),
      } as unknown as Fetcher,
    },
    {} as ExecutionContext
  )

describe("the console's stylesheet", () => {
  beforeEach(() => {
    vi.mocked(operatorOf).mockReset()
  })

  it('reaches the operator, and no cache keeps it', async () => {
    vi.mocked(operatorOf).mockResolvedValue('owner@example.com')
    const response = await stylesheet()
    expect(await response.text()).toBe('body{}')
    expect(response.headers.get('Cache-Control')).toBe('no-store')
  })

  it('does not exist for anyone else', async () => {
    vi.mocked(operatorOf).mockResolvedValue(undefined)
    expect((await stylesheet()).status).toBe(404)
  })
})
