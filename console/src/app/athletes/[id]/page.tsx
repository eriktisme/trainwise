import { TopBar } from '../../top-bar'
import { Athlete } from './athlete'

const Page = async ({
  params,
}: {
  readonly params: Promise<{ readonly id: string }>
}) => {
  const { id } = await params
  return (
    <>
      <TopBar current="/athletes" />
      <main className="mx-auto max-w-6xl px-6 py-10">
        <Athlete id={id} />
      </main>
    </>
  )
}

export default Page
