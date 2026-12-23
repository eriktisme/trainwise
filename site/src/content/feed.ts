import { SITE_URL, type Section } from './site'

const escape = (text: string): string =>
  text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')

const sent = (day: string): string => new Date(`${day}T00:00:00Z`).toUTCString()

/** One section's RSS feed, so a reader of the articles is not sent every week of the log. */
export const feedOf = (
  section: Section,
  description: string,
  pages: readonly {
    readonly slug: string
    readonly title: string
    readonly description: string
    readonly date: string
  }[]
): Response => {
  const items = pages.map((page) => {
    const url = `${SITE_URL}${section.path}/${page.slug}`
    return `<item>
<title>${escape(page.title)}</title>
<link>${url}</link>
<guid isPermaLink="true">${url}</guid>
<description>${escape(page.description)}</description>
<pubDate>${sent(page.date)}</pubDate>
</item>`
  })
  return new Response(
    `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
<channel>
<title>TrainWise - ${section.name}</title>
<link>${SITE_URL}${section.path}</link>
<description>${escape(description)}</description>
<language>en-us</language>
<atom:link href="${SITE_URL}${section.feed}" rel="self" type="application/rss+xml"/>
${items.join('\n')}
</channel>
</rss>
`,
    { headers: { 'Content-Type': 'application/rss+xml; charset=utf-8' } }
  )
}
