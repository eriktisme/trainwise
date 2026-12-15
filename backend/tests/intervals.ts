import type { Hono } from 'hono'

/** Approves or denies at the fake Intervals.icu as an Athlete would, and answers where it sent the browser. */
export const approveAt = async (
  authorizeUrl: string,
  fetcher: (input: string) => Promise<Response>,
  approve = true
): Promise<URL> => {
  const page = await fetcher(authorizeUrl)
  if (!page.ok) throw new Error(`The consent page answered ${page.status}.`)
  const url = new URL(authorizeUrl)
  // The fake Hevy serves its pages under /hevy, beside the fake Intervals.icu's.
  url.pathname = url.pathname.replace(/authorize$/, 'decide')
  url.searchParams.set('approve', String(approve))
  const decided = await fetcher(url.toString())
  const location = decided.headers.get('Location')
  if (location === null) throw new Error('The consent page did not redirect.')
  return new URL(location)
}

/** A fetch that reaches a Hono app in memory, never the network. */
export const inMemory =
  (app: Hono) =>
  (input: string | URL | Request, init?: RequestInit): Promise<Response> =>
    Promise.resolve(
      app.request(input instanceof Request ? input : String(input), init)
    )
