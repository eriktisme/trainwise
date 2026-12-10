import { createServer, type IncomingMessage } from 'node:http'
import type { AddressInfo } from 'node:net'

import { PATIENCE_MS } from '@/tests/jobs'

/*
 * A stand-in for Sentry: a server on loopback that keeps every error event a
 * Worker sends, so a test reads what would have left for Sentry without
 * reaching the network.
 */
export interface LocalSentry {
  readonly dsn: string
  /** Each event as the Worker sent it, raw, and parsed. */
  readonly nextEvent: (timeoutMs?: number) => Promise<SentEvent>
  readonly close: () => Promise<void>
}

export interface SentEvent {
  readonly raw: string
  readonly event: {
    readonly transaction?: string
    readonly exception?: {
      readonly values?: readonly {
        readonly type?: string
        readonly value?: string
      }[]
    }
  }
}

const bodyOf = async (request: IncomingMessage): Promise<string> => {
  const chunks: Buffer[] = []
  for await (const chunk of request) chunks.push(chunk as Buffer)
  return Buffer.concat(chunks).toString('utf8')
}

// An envelope is a header line, then an item header and its payload per item.
const eventsOf = (envelope: string): SentEvent[] => {
  const lines = envelope.split('\n').slice(1)
  const events: SentEvent[] = []
  for (let index = 0; index + 1 < lines.length; index += 2) {
    const header = JSON.parse(lines[index] ?? '{}') as { type?: string }
    const payload = lines[index + 1] ?? ''
    if (header.type === 'event')
      events.push({ raw: payload, event: JSON.parse(payload) })
  }
  return events
}

export const localSentry = async (): Promise<LocalSentry> => {
  const received: SentEvent[] = []
  const waiting: ((event: SentEvent) => void)[] = []
  const server = createServer(async (request, response) => {
    for (const event of eventsOf(await bodyOf(request))) {
      const waiter = waiting.shift()
      if (waiter === undefined) received.push(event)
      else waiter(event)
    }
    response.writeHead(200).end('{}')
  })
  await new Promise<void>((resolve) =>
    server.listen(0, '127.0.0.1', () => resolve())
  )
  const { port } = server.address() as AddressInfo
  return {
    dsn: `http://localonly@127.0.0.1:${port}/1`,
    nextEvent: (timeoutMs = PATIENCE_MS) => {
      const first = received.shift()
      if (first !== undefined) return Promise.resolve(first)
      return new Promise((resolve, reject) => {
        const timer = setTimeout(
          () => reject(new Error('Sentry received no event.')),
          timeoutMs
        )
        waiting.push((event) => {
          clearTimeout(timer)
          resolve(event)
        })
      })
    },
    close: () =>
      new Promise((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve()))
      ),
  }
}
