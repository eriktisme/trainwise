export const SITE_URL = 'https://trainwise.dev'
export const AUTHOR = 'Erik van Dam'

export interface Section {
  readonly name: string
  readonly path: '/articles' | '/season-log'
  readonly feed: string
}

export const ARTICLES: Section = {
  name: 'Articles',
  path: '/articles',
  feed: '/articles/rss.xml',
}
export const SEASON_LOG: Section = {
  name: 'Season log',
  path: '/season-log',
  feed: '/season-log/rss.xml',
}
