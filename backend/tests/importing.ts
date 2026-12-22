import type { TestEnvironment } from '@evandam93/dev-env'
import {
  Athlete,
  CONSENT_WORDING,
  IntervalsAuthorization,
  IntervalsConnection,
  UpdatePage,
} from '@repo/contracts'

import { testClockHeaders } from '@/domain/platform/test-clock'
import type { localClerk } from '@/tests/clerk'
import { approveAt } from '@/tests/intervals'
import { PATIENCE_MS } from '@/tests/jobs'
import { command } from '@/tests/season-plans'

type Clerk = Awaited<ReturnType<typeof localClerk>>

// Follows no redirect, as the phone's browser hands each one to whoever registered the address.
const manual = (input: string) => fetch(input, { redirect: 'manual' })

/** The API, the fake Intervals.icu and the jobs Worker of one test environment, as an Athlete's phone and a test reach them. */
export const importing = (environment: TestEnvironment, clerk: Clerk) => {
  const api = environment.services.api?.url ?? ''
  const intervals = environment.services.intervals?.url ?? ''
  const jobs = environment.services.jobs?.url ?? ''

  const as = async (userId: string, path: string, init: RequestInit = {}) =>
    fetch(`${api}${path}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${await clerk.sessionToken(userId)}`,
        'Content-Type': 'application/json',
        ...testClockHeaders(),
      },
    })

  const fake = async (path: string, body?: unknown) =>
    (
      await fetch(`${intervals}${path}`, {
        method: body === undefined ? 'GET' : 'POST',
        body: body === undefined ? undefined : JSON.stringify(body),
      })
    ).json() as Promise<Record<string, unknown>>

  /** Connects Intervals.icu from Connect to the API's answer, as a phone does, and answers when; it agrees to the use of health data first, as Setup asks. */
  const connectAs = async (
    userId: string,
    { agreed = true }: { readonly agreed?: boolean } = {}
  ): Promise<{ athleteId: string; connectedAt: Date }> => {
    if (agreed)
      await as(userId, '/v1/commands', {
        method: 'POST',
        body: JSON.stringify({
          commands: [
            command('answerConsent', {
              consent: 'health data',
              agreed: true,
              wording: CONSENT_WORDING['health data'],
            }),
          ],
        }),
      })
    const started = await as(userId, '/v1/providers/intervals/authorize', {
      method: 'POST',
    })
    const { authorizeUrl } = IntervalsAuthorization.parse(await started.json())
    const backAtApi = await approveAt(authorizeUrl, manual)
    const intoApp = new URL(
      (await manual(backAtApi.toString())).headers.get('Location') ?? ''
    ).searchParams
    const connected = IntervalsConnection.parse(
      await (
        await as(userId, '/v1/providers/intervals', {
          method: 'PUT',
          body: JSON.stringify({
            code: intoApp.get('code'),
            state: intoApp.get('state'),
          }),
        })
      ).json()
    )
    if (connected.status !== 'connected') throw new Error('Not connected.')
    const me = Athlete.parse(await (await as(userId, '/v1/me')).json())
    return { athleteId: me.id, connectedAt: new Date(connected.connectedAt) }
  }

  /** The first page of an Update, which carries the Import as it stands. */
  const updateOf = async (userId: string): Promise<UpdatePage> =>
    UpdatePage.parse(await (await as(userId, '/v1/updates')).json())

  /** The next page of an Update, after the cursor the phone kept. */
  const updateAfter = async (
    userId: string,
    cursor: string
  ): Promise<UpdatePage> =>
    UpdatePage.parse(
      await (
        await as(userId, `/v1/updates?cursor=${encodeURIComponent(cursor)}`)
      ).json()
    )

  /** Waits for the Import's Workflow to end, a positive signal before asserting what it did not do. */
  const importEnded = async (
    connection: { athleteId: string; connectedAt: Date },
    timeoutMs = PATIENCE_MS
  ): Promise<string> => {
    const deadline = performance.now() + timeoutMs
    for (;;) {
      const response = await fetch(
        `${jobs}/imports/${connection.athleteId}/${connection.connectedAt.getTime()}`
      )
      // 404 until the relayed message has started it.
      const { status } = (await response.json()) as { status: string }
      if (['complete', 'errored', 'terminated'].includes(status)) return status
      if (performance.now() > deadline)
        throw new Error(`The Import is still ${status}.`)
      await new Promise((resolve) => setTimeout(resolve, 50))
    }
  }

  /** Waits until the fake holds a request for a page, so the Import is part-way. */
  const pageHeld = async (timeoutMs = PATIENCE_MS): Promise<void> => {
    const deadline = performance.now() + timeoutMs
    while ((await fake('/_fake/activities/requests')).held !== 1) {
      if (performance.now() > deadline) throw new Error('No page was held.')
      await new Promise((resolve) => setTimeout(resolve, 20))
    }
  }

  return { as, fake, connectAs, updateOf, updateAfter, importEnded, pageHeld }
}
