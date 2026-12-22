import { startTestEnvironment, type TestEnvironment } from '@evandam93/dev-env'
import { beforeAll, describe, expect, it } from 'vitest'

let environment: TestEnvironment

beforeAll(async () => {
  environment = await startTestEnvironment('backend', {
    without: ['jobs', 'intervals', 'console'],
  })
})

const apiUrl = (): string => {
  const url = environment.services.api?.url
  if (url === undefined) throw new Error('The API is not running.')
  return url
}

describe('health', () => {
  it('answers ok while the database answers', async () => {
    const response = await fetch(`${apiUrl()}/health`)

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ status: 'ok' })
  })

  it('fails while the database is down, and recovers once it is back', async () => {
    await environment.stopService('postgres')
    try {
      const response = await fetch(`${apiUrl()}/health`)
      expect(response.status).toBe(500)
    } finally {
      await environment.startService('postgres')
    }

    const response = await fetch(`${apiUrl()}/health`)
    expect(response.status).toBe(200)
  })
})
