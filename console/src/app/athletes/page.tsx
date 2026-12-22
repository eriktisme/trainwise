import { TopBar } from '../top-bar'

const Page = () => (
  <>
    <TopBar current="/athletes" />
    <main className="mx-auto max-w-6xl px-6 py-10">
      <h1 className="text-xl font-semibold">Athletes</h1>
      <p className="mt-2 text-sm text-muted">
        Find one with the search above, by their exact email, Athlete id or
        ticket number. The console never lists them.
      </p>
    </main>
  </>
)

export default Page
