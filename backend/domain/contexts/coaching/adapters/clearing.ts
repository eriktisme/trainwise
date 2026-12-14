import { CLEARING_BETA } from '../domain/history'

// What a 400 says when the API, or a gateway that dropped the beta header, will not take the clearing.
const NAMES_CLEARING = /context_management|context-management/

/**
 * Sends each request, and sends one the API refused for its clearing of old
 * tool answers once more without it, so a refusal never fails a turn. Since
 * which answers a Conversation clears only grows, every later turn would be
 * refused too; `refused` hears of each one, so it is noticed and fixed.
 */
export const withClearingFallback =
  (send: typeof fetch, refused: () => void): typeof fetch =>
  async (input, init) => {
    const response = await send(input, init)
    if (response.status !== 400 || typeof init?.body !== 'string')
      return response
    const { context_management: clearing, ...body } = JSON.parse(
      init.body
    ) as Record<string, unknown>
    if (clearing === undefined) return response
    if (!NAMES_CLEARING.test(await response.clone().text())) return response
    refused()
    const headers = new Headers(init.headers)
    const betas = (headers.get('anthropic-beta') ?? '')
      .split(',')
      .map((beta) => beta.trim())
      .filter((beta) => beta !== '' && beta !== CLEARING_BETA)
    if (betas.length > 0) headers.set('anthropic-beta', betas.join(','))
    else headers.delete('anthropic-beta')
    return send(input, { ...init, headers, body: JSON.stringify(body) })
  }

/** Reported when the API refused to clear old tool answers, and the call was sent again without clearing. */
export class ClearingRefused extends Error {
  override name = 'ClearingRefused'
}
