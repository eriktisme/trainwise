import { articles, entries } from 'virtual:content'

import { ARTICLES, SEASON_LOG, SITE_URL } from '../content/site'

const listed = (
  path: string,
  pages: readonly { readonly slug: string; readonly date: string }[]
) =>
  pages[0] === undefined
    ? []
    : [
        { url: `${SITE_URL}${path}`, lastModified: pages[0].date },
        ...pages.map(({ slug, date }) => ({
          url: `${SITE_URL}${path}/${slug}`,
          lastModified: date,
        })),
      ]

const sitemap = () => [
  { url: `${SITE_URL}/` },
  ...listed(SEASON_LOG.path, entries),
  ...listed(ARTICLES.path, articles),
]

export default sitemap
