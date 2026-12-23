import type { ReactNode } from 'react'

import {
  ForecastCard,
  FuellingChecklist,
  LineKey,
  PacingPlan,
  RaceResult,
  SeasonChart,
  WeekCard,
} from '../home/figures'
import { Lockup } from '../home/lockup'
import { SiteHeader } from '../home/site-header'
import { COLUMN, HEADING, LEAD, SECTION } from '../home/styles'
import { WaitlistForm } from '../waitlist/waitlist-form'

// Bounds how long an old page outlives a deploy, with the hour in vite.config.ts's expireTime.
export const revalidate = 300

// Here rather than in the layout, so the pages kept out of search do not inherit it.
export const metadata = {
  robots: { index: true, follow: true, 'max-image-preview': 'large' },
}

const STRUCTURED_DATA = JSON.stringify({
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'Organization',
      '@id': 'https://trainwise.dev/#organization',
      name: 'TrainWise',
      url: 'https://trainwise.dev/',
      logo: 'https://trainwise.dev/apple-touch-icon.png',
    },
    {
      '@type': 'WebSite',
      name: 'TrainWise',
      url: 'https://trainwise.dev/',
      publisher: { '@id': 'https://trainwise.dev/#organization' },
    },
  ],
})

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

const Home = () => (
  <>
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: STRUCTURED_DATA }}
    />
    <SiteHeader />

    <main>
      <section
        className={`${COLUMN} flex flex-wrap items-center gap-12 pt-16 pb-[88px] max-sm:pt-8 max-sm:pb-16`}
      >
        <div className="flex min-w-0 flex-[1_1_420px] flex-col gap-[18px]">
          <h1 className="m-0 text-[48px] leading-[1.12] font-bold tracking-[-0.025em] max-sm:text-[36px]">
            Running, riding and strength, planned as one body&apos;s training.
          </h1>
          <p className="m-0 text-[18px] leading-[1.6] text-muted">
            TrainWise builds each week across all three from one Training Load,
            says why each Workout is on its day, and changes nothing until you
            accept it.
          </p>
          <div className="pt-2">
            <WaitlistForm place="hero" />
          </div>
        </div>
        <WeekCard />
      </section>

      <Section>
        <div className={`${SECTION} flex flex-col gap-7`}>
          <div className="flex flex-wrap items-end justify-between gap-x-12 gap-y-4">
            <div className="flex flex-[1_1_420px] flex-col gap-3">
              <h2 className={HEADING}>Fitter, without digging a hole</h2>
              <p className={`${LEAD} max-w-[560px]`}>
                Every Sport you train adds to one Fitness and one Fatigue.
                TrainWise builds the first and lets the second fall before each
                race.
              </p>
            </div>
            <LineKey />
          </div>
          <SeasonChart />
        </div>
      </Section>

      <Section>
        <div className={`${SECTION} flex flex-wrap items-start gap-12`}>
          <div className="flex flex-[1_1_320px] flex-col gap-3">
            <h2 className={HEADING}>Your likely race time, months ahead</h2>
            <p className={LEAD}>
              TrainWise forecasts each race as a range, says how sure it is and
              what would help, and plans the weeks between here and there.
            </p>
          </div>
          <ForecastCard />
        </div>
      </Section>

      <Section id="race-week">
        <div className={`${SECTION} flex flex-col gap-7`}>
          <div className="flex max-w-[620px] flex-col gap-3">
            <h2 className={HEADING}>Race week, on one screen</h2>
            <p className={LEAD}>
              Seven days out, TrainWise gives you a pacing plan from your
              Target, what is left of the taper, and what to eat and drink, from
              the days before to the finish.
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
              Your time against the Forecast and your Targets, recovery sized to
              the race you ran, and an image of the result to share, with none
              of your health data on it.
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
            <WaitlistForm place="foot" />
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

export default Home
