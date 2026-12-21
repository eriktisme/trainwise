import { startTestEnvironment } from '@evandam93/dev-env'
import { beforeAll, describe, expect, it } from 'vitest'

let html = ''
let site = ''

beforeAll(async () => {
  const environment = await startTestEnvironment('site')
  site = environment.services.site?.url ?? ''
  const response = await fetch(`${site}/`)
  html = await response.text()
})

const tag = (pattern: RegExp): string | undefined => pattern.exec(html)?.[1]

describe("the home page's head", () => {
  it('carries its title, description and canonical address', () => {
    expect(tag(/<title>([^<]+)<\/title>/)).toMatch(/TrainWise/)
    expect(tag(/<meta name="description" content="([^"]+)"/)).toMatch(
      /TrainWise/
    )
    expect(tag(/<link rel="canonical" href="([^"]+)"/)).toBe(
      'https://trainwise.dev'
    )
  })

  it('carries the Open Graph tags a link preview is built from', () => {
    expect(tag(/<meta property="og:title" content="([^"]+)"/)).toBe(
      tag(/<title>([^<]+)<\/title>/)
    )
    expect(tag(/<meta property="og:description" content="([^"]+)"/)).toBe(
      tag(/<meta name="description" content="([^"]+)"/)
    )
    expect(tag(/<meta property="og:url" content="([^"]+)"/)).toBe(
      'https://trainwise.dev'
    )
    expect(tag(/<meta property="og:type" content="([^"]+)"/)).toBe('website')
  })

  it('names a share image the site serves, for X and Reddit too', async () => {
    const image = tag(/<meta property="og:image" content="([^"]+)"/)
    expect(image).toMatch(/^https:\/\/trainwise\.dev\/.+\.png$/)
    expect(tag(/<meta name="twitter:image" content="([^"]+)"/)).toBe(image)
    expect(tag(/<meta name="twitter:card" content="([^"]+)"/)).toBe(
      'summary_large_image'
    )
    const response = await fetch(`${site}${new URL(image ?? '').pathname}`)
    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toBe('image/png')
  })
})
