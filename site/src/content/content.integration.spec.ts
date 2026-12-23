import { startTestEnvironment } from '@evandam93/dev-env'
import { beforeAll, describe, expect, it } from 'vitest'

// Everything here is read from test-content/.
let site = ''

beforeAll(async () => {
  const environment = await startTestEnvironment('site')
  site = environment.services.site?.url ?? ''
})

const get = (path: string) => fetch(`${site}${path}`)
const textOf = async (path: string) => (await get(path)).text()
const all = (text: string, pattern: RegExp) =>
  [...text.matchAll(pattern)].map(([, found]) => found)

describe('a published page', () => {
  it.each([
    ['/articles/missed-workout', 'What to do about a missed workout'],
    ['/season-log/longer-run', 'I ran longer than planned &amp; paid for it'],
    ['/season-log', 'A lake to run around, then a pass to ride over'],
  ])(
    '%s says what it is to search engines and link previews, with an image of its own',
    async (path, title) => {
      const html = await textOf(path)
      expect(html).toContain(`<title>${title} - TrainWise</title>`)
      expect(html).toContain(
        `<link rel="canonical" href="https://trainwise.dev${path}"`
      )
      expect(html).toContain('content="index, follow')
      const [image] = all(html, /<meta property="og:image" content="([^"]+)"/g)
      expect(image).not.toContain('share-one-plan')
      const response = await get(new URL(image ?? '').pathname)
      expect(response.headers.get('content-type')).toBe('image/png')
      const png = Buffer.from(await response.arrayBuffer())
      expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1200, 630])
    }
  )
})

describe('a draft', () => {
  it('has no page, and no list, feed or sitemap names it', async () => {
    expect((await get('/articles/unfinished')).status).toBe(404)
    for (const path of ['/articles', '/articles/rss.xml', '/sitemap.xml'])
      expect(await textOf(path)).not.toMatch(/unfinished|draft nobody/)
  })
})

describe('the feeds', () => {
  it('carry one section each, newest first, and are found from its page', async () => {
    const response = await get('/articles/rss.xml')
    expect(response.headers.get('content-type')).toMatch(
      /^application\/rss\+xml/
    )
    expect(all(await response.text(), /<guid[^>]*>([^<]+)</g)).toEqual([
      'https://trainwise.dev/articles/missed-workout',
      'https://trainwise.dev/articles/older',
    ])
    const log = await textOf('/season-log/rss.xml')
    expect(all(log, /<item>\n<title>([^<]+)</g)).toEqual([
      'I ran longer than planned &amp; paid for it',
      'Two races and one pair of legs',
    ])
    const page = await textOf('/articles')
    expect(page).toMatch(
      /<link rel="alternate" type="application\/rss\+xml" href="https:\/\/trainwise\.dev\/articles\/rss\.xml"/
    )
    expect(page).toMatch(
      /<a href="\/articles\/rss\.xml"[^>]*>Subscribe with RSS/
    )
  })
})

describe('the sitemap', () => {
  it('lists every page, and robots.txt says where it is', async () => {
    expect(
      all(await textOf('/sitemap.xml'), /<loc>([^<]+)</g).map((url) =>
        url?.replace('https://trainwise.dev', '')
      )
    ).toEqual([
      '/',
      '/season-log',
      '/season-log/longer-run',
      '/season-log/first-week',
      '/articles',
      '/articles/missed-workout',
      '/articles/older',
    ])
    expect(await textOf('/robots.txt')).toContain(
      'Sitemap: https://trainwise.dev/sitemap.xml'
    )
  })
})

describe('the season log', () => {
  it('shows the Forecast published before a race beside its result, though it missed', async () => {
    const html = await textOf('/season-log')
    expect(html).toContain('3:31 to 3:49')
    expect(html).toContain('4:04:30')
    expect(html).not.toContain('3:36 to 4:02')
  })
})
