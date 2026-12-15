import type { Meta, StoryObj } from '@storybook/react-vite'

import { Code, Page, Section } from '../book/page'
import { ThemeFrame } from '../book/theme-frame'
import { colours } from '../book/tokens'
import { themes } from '../lib/theme-css'

const GROUPS = [
  {
    heading: 'Surfaces and text',
    match: /^(background|surface|border|band|foreground|muted|sheet.*|scrim)$/,
  },
  { heading: 'The next step', match: /^accent/ },
  { heading: 'State, never emphasis', match: /^(positive|caution|danger)/ },
  {
    heading: 'Sports, Fitness and Fatigue',
    match: /^(run|ride|strength|fitness|fatigue)$/,
  },
  { heading: 'Zones 1 to 7', match: /^zone-\d$/ },
] as const

function Colour() {
  return (
    <Page
      title="Colour"
      standfirst="Neutral greys and one blue, so the numbers and the words carry a screen and colour marks the one next step. Both themes define every token."
    >
      {GROUPS.map(({ heading, match }) => (
        <Section key={heading} heading={heading}>
          <div className="grid grid-cols-2 gap-4">
            {themes.map((theme) => (
              <ThemeFrame
                key={theme}
                theme={theme}
                className="grid grid-cols-3 gap-3 rounded-2xl border border-(--color-border) p-4"
              >
                {Object.entries(colours[theme])
                  .filter(([name]) => match.test(name))
                  .map(([name, value]) => (
                    <div key={name} className="flex flex-col gap-1">
                      <div
                        className="h-11 rounded-lg border border-(--color-border)"
                        style={{ background: value }}
                      />
                      <span className="text-xs font-medium">{name}</span>
                      <span className="text-xs text-(--color-muted)">
                        {value}
                      </span>
                    </div>
                  ))}
              </ThemeFrame>
            ))}
          </div>
        </Section>
      ))}
      <Section
        heading="Using them"
        intro={
          <>
            A screen names a token, such as <Code>bg-surface</Code> or{' '}
            <Code>text-muted</Code>, never a colour. A colour that is missing is
            added to quiet.css with a reason.
          </>
        }
      />
    </Page>
  )
}

const meta = { title: 'Tokens/Colour', component: Colour } satisfies Meta<
  typeof Colour
>

export default meta

// Named as the title's last part, so the sidebar shows one entry for the page.
export const Entry: StoryObj<typeof meta> = { name: 'Colour' }
