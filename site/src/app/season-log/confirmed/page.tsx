import { SiteHeader } from '../../../home/site-header'
import { HEADING, LEAD, SECTION } from '../../../home/styles'

// Brevo's double opt-in link lands here once followed; the same for everyone, so cached like the home page, and not indexed.
export const metadata = {
  title: 'Subscribed to the season log - TrainWise',
  robots: { index: false, follow: false },
}

const Confirmed = () => (
  <>
    <SiteHeader />
    <main className="border-t border-border">
      <div className={`${SECTION} flex flex-col items-start gap-3`}>
        <h1 className={HEADING}>You&apos;re subscribed to the season log</h1>
        <p className={`${LEAD} max-w-[480px]`}>
          The next one goes to the email you just confirmed. Each has an
          unsubscribe link at the bottom, and leaving it keeps your place on the
          waitlist.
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

export default Confirmed
