import { TopBar } from './top-bar'

const NotFound = () => (
  <>
    <TopBar />
    <main className="mx-auto max-w-6xl px-6 py-10">
      <h1 className="text-xl font-semibold">No such page</h1>
      <p className="mt-2 text-sm text-muted">
        The console has no page at this address.
      </p>
    </main>
  </>
)

export default NotFound
