import { startTestEnvironment } from '@evandam93/dev-env'
import { beforeAll, describe, expect, it } from 'vitest'

let html = ''

beforeAll(async () => {
  const environment = await startTestEnvironment('site')
  const response = await fetch(`${environment.services.site?.url}/`)
  html = await response.text()
})

// What a search engine or a link preview reads, rendered by Next.js itself.
const tag = (pattern: RegExp): string | undefined => pattern.exec(html)?.[1]

describe("the home page's head", () => {
  it('carries its title, description and canonical address', () => {
    expect(tag(/<title>([^<]+)<\/title>/)).toMatch(/TrainWise/)
    expect(tag(/<meta name="description" content="([^"]+)"/)).toMatch(
      /forecasts each race/
    )
    expect(tag(/<link rel="canonical" href="([^"]+)"/)).toBe(
      'https://trainwise.dev'
    )
  })

  it('carries the Open Graph tags a link preview is built from', () => {
    expect(tag(/<meta property="og:title" content="([^"]+)"/)).toMatch(
      /TrainWise/
    )
    expect(tag(/<meta property="og:description" content="([^"]+)"/)).toMatch(
      /forecasts each race/
    )
    expect(tag(/<meta property="og:url" content="([^"]+)"/)).toBe(
      'https://trainwise.dev'
    )
    expect(tag(/<meta property="og:type" content="([^"]+)"/)).toBe('website')
  })
})
