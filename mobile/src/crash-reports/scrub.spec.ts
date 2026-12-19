import type { ErrorEvent } from '@sentry/react-native'
import { describe, expect, it } from 'vitest'

import { SCREEN_CONTEXT, scrubEvent } from './scrub'

const COACH = 'my knee hurts on the long run with Sam'
const CONVERSATION = '01a24f65-eb1b-7129-9456-831b75cb23b9'
const EMAIL = 'sam@example.com'

const failedSend = () =>
  Object.assign(new TypeError(`Could not send "${COACH}"`), {
    code: 'ERR_NETWORK',
  })

const eventOf = (error: Error): ErrorEvent => ({
  type: undefined,
  message: error.message,
  exception: {
    values: [
      {
        type: 'TypeError',
        value: error.message,
        stacktrace: {
          frames: [
            {
              filename: 'app:///main.jsbundle',
              function: 'ask',
              lineno: 12,
              colno: 4,
              in_app: true,
              context_line: `ask('${COACH}')`,
              vars: { text: COACH },
            },
          ],
        },
      },
    ],
  },
  user: { id: 'user_2abc', email: EMAIL, ip_address: '10.0.0.1' },
  request: {
    url: `https://api.trainwise.dev/v1/conversations/${CONVERSATION}`,
  },
  extra: { asked: COACH },
  tags: { email: EMAIL },
  contexts: {
    [SCREEN_CONTEXT]: { pattern: '/conversation/[id]' },
    device: { model: 'iPhone17,1', name: "Sam's iPhone", timezone: 'CET' },
    os: { name: 'iOS', version: '26.1' },
    app: { app_version: '1.4.0', device_app_hash: 'a1b2c3' },
  },
  breadcrumbs: [
    {
      category: 'console',
      level: 'log',
      message: `sending ${COACH}`,
      timestamp: 1,
    },
    {
      type: 'http',
      category: 'fetch',
      level: 'info',
      data: {
        url: `https://api.trainwise.dev/v1/conversations/${CONVERSATION}`,
        method: 'POST',
      },
      timestamp: 2,
    },
  ],
})

describe('scrubEvent', () => {
  it('keeps no message, URL, log line or person data, only what names the error and where', () => {
    const error = failedSend()

    const scrubbed = scrubEvent(eventOf(error), { originalException: error })

    const sent = JSON.stringify(scrubbed)
    for (const secret of [
      COACH,
      CONVERSATION,
      EMAIL,
      '10.0.0.1',
      "Sam's iPhone",
      'a1b2c3',
    ])
      expect(sent).not.toContain(secret)
    expect(scrubbed.exception?.values?.[0]?.value).toBe('TypeError ERR_NETWORK')
    expect(scrubbed.transaction).toBe('/conversation/[id]')
    expect(scrubbed.contexts?.device?.model).toBe('iPhone17,1')
    expect(scrubbed.breadcrumbs).toEqual([
      { category: 'fetch', level: 'info', timestamp: 2 },
    ])
  })
})
