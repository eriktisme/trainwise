import type { Meta, StoryObj } from '@storybook/react-vite'

import { Code, Page, Section } from '../book/page'
import { scale } from '../book/tokens'

const SAMPLE = 'Threshold intervals, 3 × 12 min at 4:35 /km'

function Type() {
  return (
    <Page
      title="Type"
      standfirst="One family, Inter, at four weights: Regular, Medium, SemiBold and Bold. A screen picks a step from this scale and never sets its own size."
    >
      <Section heading="The scale">
        <div className="flex flex-col">
          {scale.text.map(({ name, size, lineHeight }) => (
            <div
              key={name}
              className="flex items-baseline gap-6 border-t border-(--color-border) py-3"
            >
              <span className="w-40 shrink-0 text-sm text-(--color-muted)">
                <Code>text-{name}</Code> {size} / {lineHeight}
              </span>
              <span style={{ fontSize: size, lineHeight }}>{SAMPLE}</span>
            </div>
          ))}
        </div>
      </Section>
      <Section heading="Weights">
        <div className="flex flex-col gap-2 text-xl">
          <span className="font-normal">
            Regular 400: body text and captions
          </span>
          <span className="font-medium">
            Medium 500: labels that need a little weight
          </span>
          <span className="font-semibold">
            SemiBold 600: section headings and buttons
          </span>
          <span className="font-bold">
            Bold 700: screen titles and the number that matters
          </span>
        </div>
      </Section>
      <Section
        heading="Inter and its licence"
        intro={
          <>
            Inter is by Rasmus Andersson, under the SIL Open Font License 1.1,
            which lets TrainWise ship it in the app and on the web. The app
            builds it in from <Code>@expo-google-fonts/inter</Code>, and this
            book loads the same files. A column of numbers, such as forecast
            times, uses Inter's tabular figures, <Code>tabular-nums</Code>, so
            it lines up.
          </>
        }
      />
    </Page>
  )
}

const meta = { title: 'Tokens/Type', component: Type } satisfies Meta<
  typeof Type
>

export default meta

// Named as the title's last part, so the sidebar shows one entry for the page.
export const Entry: StoryObj<typeof meta> = { name: 'Type' }
