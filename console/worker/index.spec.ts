import { beforeEach, describe, expect, it, vi } from 'vitest'

import { operatorOf } from './access'
import worker from './index'
import { OPERATOR_HEADER } from './operator-header'

vi.mock('./access')
// vinext answers 404 for its own built files, as it does in the deployed Worker, and here a page says who it was rendered for.
vi.mock('vinext/server/fetch-handler', () => ({
  default: {
    fetch: async (request: Request) =>
      new URL(request.url).pathname.startsWith('/_next/')
        ? new Response(null, { status: 404 })
        : new Response(request.headers.get(OPERATOR_HEADER)),
  },
}))

const answerTo = (path: string, headers: Record<string, string> = {}) =>
  worker.fetch(
    new Request(`https://console.example.com${path}`, { headers }),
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

const stylesheet = () => answerTo('/_next/static/css/a.css')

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

describe('a page of the console', () => {
  it('is rendered for the operator Access verified, never one the browser named', async () => {
    vi.mocked(operatorOf).mockResolvedValue('owner@example.com')
    const page = await answerTo('/', { [OPERATOR_HEADER]: 'other@example.com' })
    expect(await page.text()).toBe('owner@example.com')
  })
})
