import type { Bounded } from '@repo/contracts'

/** Says that a list shows only its first rows, when more are stored. */
export const More = ({ list }: { readonly list: Bounded<unknown> }) =>
  list.more && (
    <p className="text-sm text-muted">
      Only these {list.rows.length} are shown; more exist.
    </p>
  )
