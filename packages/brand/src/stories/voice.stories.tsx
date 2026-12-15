import type { Meta, StoryObj } from '@storybook/react-vite'

import { Page, Section } from '../book/page'
import { voice, wordsToAvoid } from '../voice'

function Voice() {
  return (
    <Page
      title="Voice"
      standfirst="TrainWise talks like a coach who respects the athlete: it says why, offers rather than orders, and never makes a missed day a failure. The examples are lines the app ships."
    >
      {voice.map(({ rule, why, line, not }) => (
        <Section key={rule} heading={rule} intro={why}>
          <div className="grid grid-cols-2 gap-4">
            <div className="rounded-xl border border-(--color-border) p-4">
              <p className="mb-2 text-sm font-semibold text-(--color-positive)">
                In the app
              </p>
              <p>{line}</p>
            </div>
            <div className="rounded-xl border border-(--color-border) p-4">
              <p className="mb-2 text-sm font-semibold text-(--color-danger)">
                Not this
              </p>
              <p className="text-(--color-muted)">{not}</p>
            </div>
          </div>
        </Section>
      ))}
      <Section
        heading="Words to avoid"
        intro={`${wordsToAvoid.join(', ')}. Each asks the reader to take our word for it.`}
      />
    </Page>
  )
}

const meta = { title: 'Brand/Voice', component: Voice } satisfies Meta<
  typeof Voice
>

export default meta

// Named as the title's last part, so the sidebar shows one entry for the page.
export const Entry: StoryObj<typeof meta> = { name: 'Voice' }
