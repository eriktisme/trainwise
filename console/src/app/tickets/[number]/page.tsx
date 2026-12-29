import { TicketNumber } from '@repo/contracts'

import { TopBar } from '../../top-bar'
import { Ticket } from './ticket'

const Page = async ({
  params,
}: {
  readonly params: Promise<{ readonly number: string }>
}) => {
  const number = TicketNumber.safeParse(Number((await params).number))
  return (
    <>
      <TopBar current="/tickets" wide />
      <main className="mx-auto max-w-screen-2xl px-6 py-10">
        {number.success ? (
          <Ticket number={number.data} />
        ) : (
          <>
            <h1 className="text-xl font-semibold">No such ticket</h1>
            <p className="mt-2 text-sm text-muted">
              A ticket has a number, such as 12.
            </p>
          </>
        )}
      </main>
    </>
  )
}

export default Page
