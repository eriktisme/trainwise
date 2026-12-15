import type { ReactNode } from 'react'

import { ThemeFrame } from './theme-frame'

export function Page({
  title,
  standfirst,
  children,
}: {
  readonly title: string
  readonly standfirst: string
  readonly children: ReactNode
}) {
  return (
    <ThemeFrame theme="light" className="min-h-screen font-sans">
      <article className="mx-auto flex max-w-5xl flex-col gap-12 px-6 py-12">
        <header className="flex flex-col gap-3">
          <p className="text-sm text-(--color-muted)">TrainWise brand book</p>
          <h1 className="text-4xl font-bold">{title}</h1>
          <p className="max-w-2xl text-lg text-(--color-muted)">{standfirst}</p>
        </header>
        {children}
      </article>
    </ThemeFrame>
  )
}

export function Section({
  heading,
  intro,
  children,
}: {
  readonly heading: string
  readonly intro?: ReactNode
  readonly children?: ReactNode
}) {
  return (
    <section className="flex flex-col gap-4">
      <h2 className="border-b border-(--color-border) pb-2 text-xl font-semibold">
        {heading}
      </h2>
      {intro === undefined ? null : (
        <div className="max-w-2xl text-(--color-muted)">{intro}</div>
      )}
      {children}
    </section>
  )
}

/** Something to copy, such as a token or a path. */
export function Code({ children }: { readonly children: ReactNode }) {
  return (
    <code className="rounded-sm bg-(--color-surface) px-1.5 py-0.5 font-mono text-[0.9em]">
      {children}
    </code>
  )
}
