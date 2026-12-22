/** The console's pages, in the order the top bar shows them; each issue in Stage 13 fills one. */
export const PAGES = [
  { path: '/', label: 'Today' },
  { path: '/tickets', label: 'Tickets' },
  { path: '/athletes', label: 'Athletes' },
  { path: '/audit', label: 'Audit log' },
] as const

export type Page = (typeof PAGES)[number]

/** The page a path opens, or undefined for a path the console does not have. */
export const pageAt = (path: string): Page | undefined =>
  PAGES.find((page) => page.path === path)
