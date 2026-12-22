import { operatorOf } from './access'

interface Env {
  readonly ASSETS: Fetcher
  readonly ACCESS_TEAM_DOMAIN: string
  readonly ACCESS_AUD: string
}

// The same answer for a missing or wrong token as for a page that does not exist, so it says nothing about the console.
const NOT_FOUND = () => new Response(null, { status: 404 })

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const operator = await operatorOf(request, {
      teamDomain: env.ACCESS_TEAM_DOMAIN,
      audience: env.ACCESS_AUD,
    })
    if (operator === undefined) return NOT_FOUND()
    const response = await env.ASSETS.fetch(request)
    // Every page holds what an operator sees about Athletes, so no browser or shared cache keeps it.
    const headers = new Headers(response.headers)
    headers.set('Cache-Control', 'no-store')
    return new Response(response.body, { status: response.status, headers })
  },
} satisfies ExportedHandler<Env>
