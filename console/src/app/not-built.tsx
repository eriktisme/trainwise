import { TopBar } from './top-bar'

/** A page whose Stage 13 issue is still to come. */
export const NotBuilt = ({
  title,
  path,
}: {
  readonly title: string
  readonly path: string
}) => (
  <>
    <TopBar current={path} />
    <main className="mx-auto max-w-6xl px-6 py-10">
      <h1 className="text-xl font-semibold">{title}</h1>
      <p className="mt-2 text-sm text-muted">Not built yet.</p>
    </main>
  </>
)
