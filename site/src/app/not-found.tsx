import { SiteHeader } from '../home/site-header'
import { HEADING, LEAD, SECTION } from '../home/styles'

// A 404 already carries noindex from the framework, so only the title is set here.
export const metadata = { title: 'Page not found - TrainWise' }

const NotFound = () => (
  <>
    <SiteHeader />
    <main className="border-t border-border">
      <div className={`${SECTION} flex flex-col items-start gap-3`}>
        <h1 className={HEADING}>This page isn&apos;t here</h1>
        <p className={`${LEAD} max-w-[480px]`}>
          The address may have a typo, or the page may have moved.
        </p>
        <a
          href="/"
          className="mt-2 flex min-h-11 items-center text-base font-semibold text-accent underline underline-offset-[3px]"
        >
          Go to the home page
        </a>
      </div>
    </main>
  </>
)

export default NotFound
