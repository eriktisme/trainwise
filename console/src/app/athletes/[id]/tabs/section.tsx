import type { ReactNode } from 'react'

/** One part of a tab, named by its heading. */
export const Section = ({
  id,
  title,
  children,
}: {
  readonly id: string
  readonly title: string
  readonly children: ReactNode
}) => (
  <section aria-labelledby={id}>
    <h2 id={id} className="mb-3 text-base font-semibold">
      {title}
    </h2>
    {children}
  </section>
)
