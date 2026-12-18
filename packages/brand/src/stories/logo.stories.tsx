import type { Meta, StoryObj } from '@storybook/react-vite'

import adaptiveIcon from '../logo/adaptive-icon.svg?url'
import appIconDark from '../logo/app-icon-dark.svg?url'
import appIconTinted from '../logo/app-icon-tinted.svg?url'
import appIcon from '../logo/app-icon.svg?url'
import splashDark from '../logo/splash-dark.svg?url'
import splash from '../logo/splash.svg?url'
import favicon from '../logo/favicon.svg?url'
import lockupDark from '../logo/lockup-dark.svg?url'
import lockup from '../logo/lockup.svg?url'
import markDark from '../logo/intervals-dark.svg?url'
import mark from '../logo/intervals.svg?url'
import { Code, Page, Section } from '../book/page'
import { ThemeFrame } from '../book/theme-frame'

const BARS = [
  { x: 6, y: 28, height: 13, easy: true },
  { x: 15.5, y: 9, height: 32, easy: false },
  { x: 25, y: 28, height: 13, easy: true },
  { x: 34.5, y: 9, height: 32, easy: false },
] as const

// Drawn here only for the misuses; the real mark is always one of the files.
function Misuse({
  heights = [13, 32, 13, 32],
  easy = 'var(--color-zone-2)',
  hard = 'var(--color-accent)',
  width = 64,
}: {
  readonly heights?: readonly number[]
  readonly easy?: string
  readonly hard?: string
  readonly width?: number
}) {
  return (
    <svg
      viewBox="0 0 48 48"
      width={width}
      height={64}
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      {BARS.map((bar, index) => {
        const height = heights[index] ?? bar.height
        return (
          <rect
            key={bar.x}
            x={bar.x}
            y={41 - height}
            width={7}
            height={height}
            rx={2}
            fill={bar.easy ? easy : hard}
          />
        )
      })}
    </svg>
  )
}

function Logo() {
  return (
    <Page
      title="Logo"
      standfirst="Intervals: four bars, easy, hard, easy, hard, as the app draws a Workout. Light bars are the easy parts in Zone 2, dark ones the hard parts in the accent blue."
    >
      <Section heading="The mark and the lockup">
        <div className="grid grid-cols-2 gap-4">
          {(['light', 'dark'] as const).map((theme) => (
            <ThemeFrame
              key={theme}
              theme={theme}
              className="flex flex-col items-start gap-8 rounded-2xl border border-(--color-border) p-8"
            >
              <img
                src={theme === 'light' ? mark : markDark}
                width={96}
                height={96}
                alt={`The mark, ${theme}`}
              />
              <img
                src={theme === 'light' ? lockup : lockupDark}
                height={32}
                alt={`The lockup, ${theme}`}
              />
              <p className="text-sm text-(--color-muted)">{theme}</p>
            </ThemeFrame>
          ))}
        </div>
        <p className="max-w-2xl text-(--color-muted)">
          The lockup sets TrainWise in Inter Bold at -0.02em beside the mark,
          its cap height about two thirds of the mark's. Its letters are
          outlines, so it draws the same where Inter is not installed. Files:{' '}
          <Code>intervals.svg</Code> and <Code>intervals-dark.svg</Code> for the
          mark, <Code>lockup.svg</Code> and <Code>lockup-dark.svg</Code> for the
          lockup.
        </p>
      </Section>

      <Section
        heading="App icon, splash and favicon"
        intro={
          <>
            The app's icon is white bars on the accent, the easy ones at 55%.
            iOS also gets the mark's dark colours on the surface in dark mode,
            and a white template on black that it tints. Each file is a full
            square, since iOS rounds the corners itself. The app's{' '}
            <Code>pnpm icons</Code> renders these files into the PNGs{' '}
            <Code>app.config.ts</Code> points at, so they are the only source.{' '}
            <Code>favicon.svg</Code> switches with the browser's theme.
          </>
        }
      >
        <div className="flex flex-wrap items-end gap-8 text-sm text-(--color-muted)">
          {[
            { src: appIcon, label: 'iOS, light' },
            { src: appIconDark, label: 'iOS, dark' },
            { src: appIconTinted, label: 'iOS, tinted' },
          ].map(({ src, label }) => (
            <figure key={label} className="flex flex-col items-center gap-2">
              <img
                src={src}
                width={120}
                height={120}
                className="rounded-[27px]"
                alt=""
              />
              <figcaption>{label}</figcaption>
            </figure>
          ))}
          <figure className="flex flex-col items-center gap-2">
            <img
              src={adaptiveIcon}
              width={120}
              height={120}
              className="rounded-full bg-(--color-accent)"
              alt=""
            />
            <figcaption>Android</figcaption>
          </figure>
          <figure className="flex flex-col items-center gap-2">
            <span className="flex items-end gap-3">
              <img src={favicon} width={32} height={32} alt="" />
              <img src={favicon} width={16} height={16} alt="" />
            </span>
            <figcaption>Favicon, 32 and 16 px</figcaption>
          </figure>
        </div>
        <div className="flex gap-4">
          {[splash, splashDark].map((src) => (
            <img
              key={src}
              src={src}
              width={120}
              height={240}
              className="rounded-xl border border-(--color-border) object-cover"
              alt=""
            />
          ))}
          <p className="self-end text-sm text-(--color-muted)">
            The splash, light and dark, on the page colour.
          </p>
        </div>
      </Section>

      <Section
        heading="Clear space and minimum size"
        intro="Keep the height of a short bar clear on every side, a quarter of the mark's height. The mark alone goes down to 16 px, as a favicon; below 24 px it stands without the name."
      >
        <div className="flex items-center gap-12">
          <div className="border border-dashed border-(--color-muted) p-[26px]">
            <img
              src={mark}
              width={96}
              height={96}
              alt="The mark with its clear space"
            />
          </div>
          <div className="flex items-end gap-6 text-sm text-(--color-muted)">
            {[16, 24, 48].map((size) => (
              <span key={size} className="flex flex-col items-center gap-2">
                <img src={mark} width={size} height={size} alt="" />
                {size} px
              </span>
            ))}
          </div>
        </div>
      </Section>

      <Section
        heading="Not this"
        intro="The rhythm, easy then hard, and the two blues are what make it read as a workout rather than a signal-strength icon."
      >
        <div className="grid grid-cols-4 gap-4 text-sm text-(--color-muted)">
          <figure className="flex flex-col items-center gap-2">
            <Misuse heights={[32, 13, 32, 13]} />
            <figcaption>Bars in another order</figcaption>
          </figure>
          <figure className="flex flex-col items-center gap-2">
            <Misuse easy="var(--color-accent)" />
            <figcaption>One colour</figcaption>
          </figure>
          <figure className="flex flex-col items-center gap-2">
            <Misuse easy="var(--color-ride)" hard="var(--color-strength)" />
            <figcaption>Other colours</figcaption>
          </figure>
          <figure className="flex flex-col items-center gap-2">
            <Misuse width={110} />
            <figcaption>Stretched</figcaption>
          </figure>
        </div>
      </Section>
    </Page>
  )
}

const meta = { title: 'Brand/Logo', component: Logo } satisfies Meta<
  typeof Logo
>

export default meta

// Named as the title's last part, so the sidebar shows one entry for the page.
export const Entry: StoryObj<typeof meta> = { name: 'Logo' }
