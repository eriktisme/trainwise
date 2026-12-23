// Made by content-plugin.ts from the files in content/.
declare module 'virtual:content' {
  /** Newest first, without drafts unless `vite dev` shows them. */
  export const articles: readonly import('./content/types').Article[]
  export const entries: readonly import('./content/types').Entry[]
  export const season: import('./content/types').SeasonLog | undefined
}
