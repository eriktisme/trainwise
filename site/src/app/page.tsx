import type { ReactNode } from 'react'

import {
  ForecastCard,
  FuellingChecklist,
  LineKey,
  PacingPlan,
  RaceResult,
  SeasonChart,
} from '../home/figures'
import { JoinLink } from '../home/join-link'
import { Lockup } from '../home/lockup'
import { formPlace, type Place } from '../waitlist/place'
import { WaitlistForm, type Start } from '../waitlist/waitlist-form'

// Rendered for each request: a browser without JavaScript comes back here with the waitlist's answer in the address.
export const dynamic = 'force-dynamic'

const COLUMN = 'mx-auto box-border w-full max-w-[1080px] px-8 max-sm:px-5'
const SECTION = `${COLUMN} py-[88px] max-sm:py-16`
const HEADING =
  'm-0 text-4xl leading-[1.25] font-bold tracking-[-0.02em] max-sm:text-3xl'
const LEAD = 'm-0 text-[16px] leading-[1.6] text-muted'

const Section = ({
  id,
  children,
}: {
  readonly id?: string
  readonly children: ReactNode
}) => (
  <section id={id} className="border-t border-border">
    {children}
  </section>
)

const ANSWERS: readonly Start[] = ['joined', 'invalid', 'failed']

type SearchParams = Record<string, string | string[] | undefined>

// Without JavaScript the form posts to /waitlist, which sends the browser back here with its answer.
const startOf = (params: SearchParams, place: Place): Start => {
  const answer = ANSWERS.find((stage) => stage === params.waitlist)
  return answer !== undefined && formPlace(params.form) === place
    ? answer
    : 'ready'
}

const Home = async ({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParams>
}) => {
  const params = await searchParams
  return (
    <>
      <header
        id="top"
        className={`${COLUMN} flex flex-wrap items-center justify-between gap-4 py-5`}
      >
        <a
          href="/"
          aria-label="TrainWise home"
          className="flex min-h-11 items-center"
        >
          <Lockup height={28} />
        </a>
        <nav className="flex flex-wrap items-center gap-6 text-base">
          <a
            href="#race-week"
            className="flex min-h-11 items-center text-muted no-underline hover:text-accent"
          >
            Race week
          </a>
          <JoinLink />
        </nav>
      </header>

      <main>
        <section
          className={`${COLUMN} flex flex-wrap items-center gap-12 pt-16 pb-[88px] max-sm:pt-8 max-sm:pb-16`}
        >
          <div className="flex min-w-0 flex-[1_1_420px] flex-col gap-[18px]">
            <h1 className="m-0 text-[48px] leading-[1.12] font-bold tracking-[-0.025em] max-sm:text-[36px]">
              See how ready you&apos;ll be on race day.
            </h1>
            <p className="m-0 text-[18px] leading-[1.6] text-muted">
              TrainWise forecasts each race as a range, says how sure it is and
              what would help, and plans the weeks between here and there.
            </p>
            <div className="pt-2">
              <WaitlistForm place="hero" start={startOf(params, 'hero')} />
            </div>
          </div>
          <ForecastCard />
        </section>

        <Section>
          <div className={`${SECTION} flex flex-col gap-7`}>
            <div className="flex flex-wrap items-end justify-between gap-x-12 gap-y-4">
              <div className="flex flex-[1_1_420px] flex-col gap-3">
                <h2 className={HEADING}>Fitter, without digging a hole</h2>
                <p className={`${LEAD} max-w-[560px]`}>
                  Running, riding and strength all count toward one Fitness and
                  one Fatigue. TrainWise builds the first and lets the second
                  fall before each race.
                </p>
              </div>
              <LineKey />
            </div>
            <SeasonChart />
          </div>
        </Section>

        <Section id="race-week">
          <div className={`${SECTION} flex flex-col gap-7`}>
            <div className="flex max-w-[620px] flex-col gap-3">
              <h2 className={HEADING}>Race week, on one screen</h2>
              <p className={LEAD}>
                Seven days out, TrainWise gives you a pacing plan from your
                Target, what is left of the taper, and what to eat and drink,
                from the days before to the finish.
              </p>
            </div>
            <div className="flex flex-wrap gap-6">
              <PacingPlan />
              <FuellingChecklist />
            </div>
          </div>
        </Section>

        <Section>
          <div className={`${SECTION} flex flex-wrap items-start gap-12`}>
            <div className="flex flex-[1_1_320px] flex-col gap-3">
              <h2 className={HEADING}>After the finish</h2>
              <p className={LEAD}>
                Your time against the Forecast and your Targets, recovery sized
                to the race you ran, and an image of the result to share, with
                none of your health data on it.
              </p>
            </div>
            <RaceResult />
          </div>
        </Section>

        <Section id="join">
          <div
            className={`${SECTION} flex flex-wrap items-start justify-between gap-x-12 gap-y-8`}
          >
            <div className="flex flex-[1_1_320px] flex-col gap-2.5">
              <h2 className={HEADING}>Join the beta</h2>
              <p className={`${LEAD} max-w-[420px]`}>
                Invites go out a few at a time. iPhone only for now, and
                you&apos;ll need an Intervals.icu account.
              </p>
            </div>
            <div className="min-w-0 flex-[1_1_420px]">
              <WaitlistForm place="foot" start={startOf(params, 'foot')} />
            </div>
          </div>
        </Section>
      </main>

      <footer className="border-t border-border">
        <div className={`${COLUMN} flex items-center py-6`}>
          <Lockup height={20} />
        </div>
      </footer>
    </>
  )
}

export default Home
