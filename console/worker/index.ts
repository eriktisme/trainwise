import vinext from 'vinext/server/fetch-handler'

import { operatorOf } from './access'

interface Env {
  readonly ACCESS_TEAM_DOMAIN: string
  readonly ACCESS_AUD: string
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext) {
    const operator = await operatorOf(request, {
      teamDomain: env.ACCESS_TEAM_DOMAIN,
      audience: env.ACCESS_AUD,
    })
    // The same answer for a missing or wrong token as for a page that does not exist, so it says nothing about the console.
    if (operator === undefined) return new Response(null, { status: 404 })
    const response = await vinext.fetch(request, env, ctx)
    // Every page holds what an operator sees about Athletes, so no browser or shared cache keeps it.
    const headers = new Headers(response.headers)
    headers.set('Cache-Control', 'no-store')
    return new Response(response.body, { status: response.status, headers })
  },
}
