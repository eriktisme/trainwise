import { startTestEnvironment } from '@evandam93/dev-env'
import { beforeAll, describe, expect, it } from 'vitest'

let siteUrl = ''

beforeAll(async () => {
  const environment = await startTestEnvironment('site')
  siteUrl = environment.services.site?.url ?? ''
})

// What a browser without JavaScript lands on after posting the form: the cookie and address the route set.
const answerPage = async (query: string) => {
  const response = await fetch(`${siteUrl}/waitlist/answer?${query}`, {
    headers: { Cookie: 'waitlist-email=runner%40example.com' },
  })
  return response.text()
}

const input = (html: string, id: string): string =>
  new RegExp(`<input[^>]*id="${id}"[^>]*>`).exec(html)?.[0] ?? ''

describe('the answer page without JavaScript', () => {
  it('keeps the address sent, and the season log box as it was sent', async () => {
    const ticked = await answerPage('result=needs-javascript&seasonLog=on')
    expect(input(ticked, 'email-hero')).toContain('value="runner@example.com"')
    expect(input(ticked, 'season-log-hero')).toContain('checked')

    const unticked = await answerPage('result=needs-javascript')
    expect(input(unticked, 'season-log-hero')).not.toContain('checked')
  })
})

describe("the page Brevo's confirmation link lands on", () => {
  it('says they are subscribed, and keeps out of search', async () => {
    const response = await fetch(`${siteUrl}/season-log/confirmed`)
    const html = await response.text()

    expect(response.status).toBe(200)
    expect(html).toMatch(
      /<h1[^>]*>You(&#x27;|')re subscribed to the season log<\/h1>/
    )
    expect(html).toMatch(/<meta name="robots" content="noindex, nofollow"/)
  })
})

describe('the page the email to connect again links to', () => {
  it('opens the app at its connections, and stays out of search engines', async () => {
    const html = await (await fetch(`${siteUrl}/connect-again`)).text()

    expect(html).toContain('href="trainwise://connections"')
    expect(html).toMatch(/<meta name="robots" content="noindex, nofollow"/)
  })
})
