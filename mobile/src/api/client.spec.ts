import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { z } from 'zod'

import { callApi, streamApi } from './client'

// The dev-only switches read it as they load.
const phone = vi.hoisted(() => {
  Object.assign(globalThis, { __DEV__: false })
  return {
    connected: true,
    token: (): Promise<string | null> => Promise.resolve('token'),
    fetch: (_url: string, _init: { signal: AbortSignal }): Promise<Response> =>
      Promise.reject(new Error('not set')),
  }
})

vi.mock('expo-constants', () => ({
  default: { expoConfig: { extra: { apiUrl: 'https://api.test' } } },
}))
vi.mock('./app-version', () => ({ appVersionHeader: () => ({}) }))
vi.mock('./time-zone', () => ({ phoneTimeZone: () => 'Europe/Madrid' }))
vi.mock('@clerk/expo', () => ({
  getClerkInstance: () => ({ session: { getToken: () => phone.token() } }),
}))
vi.mock('expo-network', () => ({
  getNetworkStateAsync: async () => ({ isConnected: phone.connected }),
}))
vi.mock('expo/fetch', () => ({
  fetch: (url: string, init: { signal: AbortSignal }) => phone.fetch(url, init),
}))

// Node's own Response cannot load here, as the unit tests take away what Hermes lacks.
const answer = (status: number, body: ReadableStream<Uint8Array> | null) =>
  ({
    ok: status < 300,
    status,
    headers: { get: () => null },
    body,
  }) as unknown as Response

const text = (words: string) =>
  new ReadableStream<Uint8Array>({
    start: (controller) => {
      controller.enqueue(new TextEncoder().encode(words))
      controller.close()
    },
  })

/** A host that takes the connection and never answers. */
const silence = (_url: string, { signal }: { signal: AbortSignal }) =>
  new Promise<Response>((_, reject) =>
    signal.addEventListener('abort', () => reject(new Error('aborted')))
  )

const after = <T>(ms: number, value: T) =>
  new Promise<T>((resolve) => setTimeout(() => resolve(value), ms))

const ask = () => callApi('/v1/me', z.object({ id: z.string() }))

/** What `asked` ended in, and after how many seconds; undefined while it still waits after `most` seconds. */
const endOf = async <T>(asked: Promise<T>, most: number) => {
  let result: T | undefined
  void asked.then((value) => (result = value))
  for (let seconds = 0; seconds <= most; seconds += 1) {
    await vi.advanceTimersByTimeAsync(seconds === 0 ? 0 : 1000)
    if (result !== undefined) return { result, seconds }
  }
  return undefined
}

const UNREACHABLE = { ok: false, reason: 'unreachable' }

beforeEach(() => {
  vi.useFakeTimers()
  phone.connected = true
  phone.token = async () => 'token'
})

afterEach(() => {
  vi.useRealTimers()
})

describe('asking TrainWise', () => {
  it('stops within a few seconds when nothing answers, and says TrainWise cannot be reached', async () => {
    phone.fetch = silence

    const end = await endOf(ask(), 60)

    expect(end?.result).toEqual(UNREACHABLE)
    expect(end?.seconds).toBeLessThan(10)
  })

  it('stops as soon when the session token never comes', async () => {
    phone.fetch = silence
    phone.token = () => new Promise(() => {})

    expect((await endOf(ask(), 60))?.seconds).toBeLessThan(10)
  })

  it('tells no connection, a network without TrainWise and a fault of its own apart', async () => {
    phone.fetch = () => Promise.reject(new Error('certificate'))
    expect((await endOf(ask(), 0))?.result).toEqual(UNREACHABLE)

    phone.connected = false
    expect((await endOf(ask(), 0))?.result).toEqual({
      ok: false,
      reason: 'offline',
    })

    phone.fetch = async () => answer(500, null)
    expect((await endOf(ask(), 0))?.result).toEqual({
      ok: false,
      reason: 'failed',
      status: 500,
    })
  })

  it('waits for a slow answer for as long as TrainWise can be reached', async () => {
    phone.fetch = (url) =>
      url.endsWith('/health')
        ? after(500, answer(429, null))
        : after(120_000, answer(200, text('{"id":"athlete"}')))

    expect((await endOf(ask(), 180))?.result).toEqual({
      ok: true,
      data: { id: 'athlete' },
    })
  })

  it('never cuts off an answer that is still arriving, and does once it stops', async () => {
    let pieces = 0
    const words = new ReadableStream<Uint8Array>({
      pull: async (controller) => {
        await after(pieces === 10 ? 3_600_000 : 2000, undefined)
        pieces += 1
        controller.enqueue(new TextEncoder().encode('word '))
      },
    })
    phone.fetch = (url, init) =>
      url.endsWith('/health')
        ? silence(url, init)
        : Promise.resolve(answer(200, words))
    let heard = ''

    const end = await endOf(
      streamApi('/v1/coach/messages', {}, (piece) => {
        heard += piece
      }),
      60
    )

    expect(heard).toBe('word '.repeat(10))
    expect(end?.result).toEqual(UNREACHABLE)
    expect(end?.seconds).toBeLessThan(30)
  })
})
