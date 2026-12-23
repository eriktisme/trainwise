import type { ComponentType } from 'react'

import type { ArticleMeta, EntryMeta, Season } from './schema'

interface Built {
  /** The share image's address, whose name changes when the image does. */
  readonly share: string
}

interface BuiltPage extends Built {
  readonly slug: string
  readonly Body: ComponentType<{
    readonly components?: Readonly<Record<string, unknown>>
  }>
}

export type Article = ArticleMeta & BuiltPage & { readonly minutes: number }
export type Entry = EntryMeta & BuiltPage
export type SeasonLog = Season & Built
