import { cookies } from 'vinext/shims/headers'

import { Lockup } from '../../../home/lockup'
import { COLUMN, HEADING, LEAD, SECTION } from '../../../home/styles'
import {
  ANSWER_EMAIL_COOKIE,
  answerOf,
  SEASON_LOG_FIELD,
} from '../../../waitlist/answer'
import { WaitlistRequest } from '../../../waitlist/schema'
import { WaitlistForm } from '../../../waitlist/waitlist-form'

// A browser without JavaScript lands here from /waitlist, with its own answer and address, so it is never cached.
export const dynamic = 'force-dynamic'

export const metadata = {
  title: 'Join the beta - TrainWise',
  robots: { index: false, follow: false },
}

const Answer = async ({
  searchParams,
}: {
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>
}) => {
  const [parameters, jar] = await Promise.all([searchParams, cookies()])
  const { result } = parameters
  // Shown only if it is an address, since anyone can set the cookie.
  const sent = WaitlistRequest.safeParse({
    email: jar.get(ANSWER_EMAIL_COOKIE)?.value,
    seasonLog: false,
  })
  const email = sent.success ? sent.data.email : ''
  return (
    <>
      <header id="top" className={`${COLUMN} flex items-center py-5`}>
        <a
          href="/"
          aria-label="TrainWise home"
          className="flex min-h-11 items-center"
        >
          <Lockup height={28} />
        </a>
      </header>
      <main className="border-t border-border">
        <div
          className={`${SECTION} flex flex-wrap items-start justify-between gap-x-12 gap-y-8`}
        >
          <div className="flex flex-[1_1_320px] flex-col gap-2.5">
            <h1 className={HEADING}>Join the beta</h1>
            <p className={`${LEAD} max-w-[420px]`}>
              Invites go out a few at a time. iPhone only for now, and
              you&apos;ll need an Intervals.icu account.
            </p>
          </div>
          <div className="min-w-0 flex-[1_1_420px]">
            <WaitlistForm
              place="hero"
              start={answerOf(result)}
              email={email}
              seasonLog={parameters[SEASON_LOG_FIELD] === 'on'}
            />
          </div>
        </div>
      </main>
    </>
  )
}

export default Answer
