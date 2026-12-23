import { AUTHOR, SITE_URL, type Section } from './site'

interface Head {
  readonly path: string
  readonly title: string
  readonly description: string
  readonly section: Section
  /** The page's own share image; without one it keeps the home page's. */
  readonly share?: string
  /** The day it was published, for an article or an entry. */
  readonly date?: string
}

export const headOf = ({
  path,
  title,
  description,
  section,
  share,
  date,
}: Head) => {
  const image = {
    url: share ?? '/share-one-plan.png',
    width: 1200,
    height: 630,
    alt: share === undefined ? 'TrainWise' : title,
  }
  return {
    title: `${title} - TrainWise`,
    description,
    robots: {
      index: true,
      follow: true,
      'max-image-preview': 'large' as const,
    },
    alternates: {
      canonical: path,
      types: {
        'application/rss+xml': [
          { url: section.feed, title: `TrainWise - ${section.name}` },
        ],
      },
    },
    openGraph: {
      siteName: 'TrainWise',
      url: path,
      title,
      description,
      locale: 'en_US',
      images: [image],
      ...(date === undefined
        ? { type: 'website' as const }
        : { type: 'article' as const, publishedTime: date }),
    },
    twitter: {
      card: 'summary_large_image' as const,
      title,
      description,
      images: [image],
    },
  }
}

export const PostingData = ({
  path,
  title,
  description,
  share,
  date,
}: Required<Omit<Head, 'section'>>) => (
  <script
    type="application/ld+json"
    dangerouslySetInnerHTML={{
      __html: JSON.stringify({
        '@context': 'https://schema.org',
        '@type': 'BlogPosting',
        headline: title,
        description,
        datePublished: date,
        author: { '@type': 'Person', name: AUTHOR },
        publisher: { '@id': `${SITE_URL}/#organization` },
        image: `${SITE_URL}${share}`,
        url: `${SITE_URL}${path}`,
        mainEntityOfPage: `${SITE_URL}${path}`,
        // A "<" could close the script tag early.
      }).replaceAll('<', String.raw`\u003c`),
    }}
  />
)
