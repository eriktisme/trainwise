import type { Meta, StoryObj } from '@storybook/react-vite'

import { Code, Page, Section } from '../book/page'
import { scale } from '../book/tokens'

const STEPS = [1, 2, 3, 4, 5, 6, 8, 10, 12, 16]

function ShapeAndSpace() {
  const unit = Number.parseFloat(scale.spacing)
  return (
    <Page
      title="Shape and space"
      standfirst="Every gap is a multiple of one unit, and every corner is one of a few steps, so a screen's rhythm comes from the scale rather than from feel."
    >
      <Section
        heading={`Spacing: multiples of ${scale.spacing}`}
        intro={
          <>
            <Code>p-4</Code> is {4 * unit}px and <Code>gap-2</Code> is{' '}
            {2 * unit}px.
          </>
        }
      >
        <div className="flex items-end gap-4">
          {STEPS.map((step) => (
            <span
              key={step}
              className="flex flex-col items-center gap-2 text-xs text-(--color-muted)"
            >
              <span
                className="bg-(--color-accent)"
                style={{ width: step * unit, height: step * unit }}
              />
              {step} · {step * unit}px
            </span>
          ))}
        </div>
      </Section>
      <Section
        heading="Corners"
        intro={
          <>
            <Code>rounded-full</Code> is built in, for pills and round buttons.
          </>
        }
      >
        <div className="flex gap-6">
          {scale.radius.map(({ name, value }) => (
            <span
              key={name}
              className="flex flex-col items-center gap-2 text-xs text-(--color-muted)"
            >
              <span
                className="size-16 border-2 border-(--color-foreground)"
                style={{ borderRadius: value }}
              />
              {name} · {value}
            </span>
          ))}
        </div>
      </Section>
      <Section
        heading="Touch"
        intro="Every control is at least 44 points tall, and the primary action sits within reach of the thumb."
      />
    </Page>
  )
}

const meta = {
  title: 'Tokens/Shape and space',
  component: ShapeAndSpace,
} satisfies Meta<typeof ShapeAndSpace>

export default meta

// Named as the title's last part, so the sidebar shows one entry for the page.
export const Entry: StoryObj<typeof meta> = { name: 'Shape and space' }
