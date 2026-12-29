import { Button } from '@repo/ui/components/button'

import { SiteHeader } from '../../home/site-header'
import { HEADING, LEAD, SECTION } from '../../home/styles'

// The email that asks an Athlete to connect again leads here, since many mail apps open no app link; the same for everyone, and not indexed.
export const metadata = {
  title: 'Connect again - TrainWise',
  robots: { index: false, follow: false },
}

const ConnectAgain = () => (
  <>
    <SiteHeader invites={false} />
    <main className="border-t border-border">
      <div className={`${SECTION} flex flex-col items-start gap-3`}>
        <h1 className={HEADING}>Connect again in the app</h1>
        <p className={`${LEAD} max-w-[480px]`}>
          On the phone you train with, open TrainWise at your connections. Tap
          the one that stopped working, then Connect again.
        </p>
        <Button asChild size="lg" className="mt-2 h-11 px-5 text-base">
          <a href="trainwise://connections">Open TrainWise</a>
        </Button>
        <p className="mt-2 max-w-[480px] text-base text-pretty text-muted">
          If nothing opens, start the app yourself and tap Connections in the
          account menu.
        </p>
      </div>
    </main>
  </>
)

export default ConnectAgain
