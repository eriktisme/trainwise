/** The console's pages, in the order the top bar shows them; each issue in Stage 13 fills one. */
export const PAGES = [
  { path: '/', label: 'Today' },
  { path: '/tickets', label: 'Tickets' },
  { path: '/athletes', label: 'Athletes' },
  { path: '/audit', label: 'Audit log' },
] as const
