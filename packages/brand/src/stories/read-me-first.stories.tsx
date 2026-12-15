import type { Meta, StoryObj } from '@storybook/react-vite'

import { Code, Page, Section } from '../book/page'

function ReadMeFirst() {
  return (
    <Page
      title="Read me first"
      standfirst="TrainWise's look and voice: the Intervals mark, the Quiet colours and type, and how the app talks to an athlete. Every value here is read from the files the app ships."
    >
      <Section
        heading="Where the values live"
        intro={
          <>
            <Code>packages/brand/src/quiet.css</Code> is the one file that holds
            real colours, and the app's <Code>mobile/src/global.css</Code>{' '}
            imports it. This book parses that file when it opens, so a value
            moved there moves here too. The logo's SVG files in{' '}
            <Code>src/logo</Code> are the only other place a colour is written,
            and a spec holds each of them to a Quiet token.
          </>
        }
      />
      <Section heading="What is checked">
        <ul className="flex list-disc flex-col gap-2 pl-5 text-(--color-muted)">
          <li>
            Every text and mark colour the app puts on a surface meets WCAG AA
            in both themes, except the gaps the Contrast page records, in{' '}
            <Code>token-contrast.spec.ts</Code>.
          </li>
          <li>
            Every Voice example is a line the app ships, in{' '}
            <Code>mobile/src/ui/voice.spec.ts</Code>.
          </li>
          <li>The rest is judgement, kept by review.</li>
        </ul>
      </Section>
      <Section
        heading="Running it"
        intro={
          <>
            <Code>pnpm env:start brand</Code> runs it on this checkout's own
            port, which <Code>pnpm env:info --json</Code> gives, and{' '}
            <Code>brandbook:build</Code> writes a static copy. Neither runs in
            CI; the specs do.
          </>
        }
      />
      <Section heading="The one rule">
        <p className="max-w-2xl text-(--color-muted)">
          Colour means something. Blue marks the one next step, the sport and
          Zone colours mark data, and caution, positive and danger mark state.
          Hierarchy comes from weight, size and space, never from a colour used
          for emphasis.
        </p>
      </Section>
    </Page>
  )
}

const meta = {
  title: 'Brand/Read me first',
  component: ReadMeFirst,
} satisfies Meta<typeof ReadMeFirst>

export default meta

// Named as the title's last part, so the sidebar shows one entry for the page.
export const Entry: StoryObj<typeof meta> = { name: 'Read me first' }
