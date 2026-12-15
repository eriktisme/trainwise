import type { Meta, StoryObj } from '@storybook/react-vite'

import { Code, Page, Section } from '../book/page'
import { colours } from '../book/tokens'
import { formatRatio, thresholds } from '../lib/contrast'
import { themes, type Theme } from '../lib/theme-css'
import { measure, tokenPairs, type TokenPair } from '../lib/token-pairs'

function Measured({
  theme,
  pair,
}: {
  readonly theme: Theme
  readonly pair: TokenPair
}) {
  const { ratio, passes } = measure(colours[theme], theme, pair)
  const [foreground, background] = [
    colours[theme][pair.foreground],
    colours[theme][pair.background],
  ]
  return (
    <span className="flex items-center gap-2">
      <span
        className="flex h-6 w-9 items-center justify-center rounded-md border border-(--color-border) text-xs font-semibold"
        style={{ background, color: foreground }}
      >
        {pair.use === 'nonText' ? (
          <span
            className="size-2.5 rounded-full"
            style={{ background: foreground }}
          />
        ) : (
          'Aa'
        )}
      </span>
      <span className={passes ? '' : 'font-semibold text-(--color-caution)'}>
        {formatRatio(ratio)}
        {passes ? '' : `, under ${thresholds[pair.use]}:1`}
      </span>
    </span>
  )
}

function Contrast() {
  return (
    <Page
      title="Contrast"
      standfirst="Every text and mark colour the app puts on a surface, measured in both themes against WCAG AA: 4.5:1 for text, 3:1 for marks a reader needs to see."
    >
      <Section
        heading="Measured, and checked in CI"
        intro={
          <>
            This table and <Code>token-contrast.spec.ts</Code> read the same
            list, <Code>token-pairs.ts</Code>, so the page cannot show a pass
            the spec disagrees with. A pair that misses its bar is recorded with
            its reason, and the list may only shrink.
          </>
        }
      >
        <table className="w-full table-fixed text-left text-sm">
          <thead className="text-(--color-muted)">
            <tr>
              <th className="w-64 py-2 font-medium">Pair</th>
              <th className="py-2 font-medium">Where</th>
              {themes.map((theme) => (
                <th key={theme} className="w-48 py-2 font-medium">
                  {theme}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {tokenPairs.map((pair) => (
              <tr
                key={`${pair.foreground}-${pair.background}`}
                className="border-t border-(--color-border)"
              >
                <td className="py-2 pr-4">
                  {pair.foreground} on {pair.background}
                </td>
                <td className="py-2 pr-4 text-(--color-muted)">{pair.where}</td>
                {themes.map((theme) => (
                  <td key={theme} className="py-2 pr-4">
                    <Measured theme={theme} pair={pair} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </Section>
      <Section
        heading="Recorded gaps"
        intro="Each pair that misses its bar, and why it stays. Fixing one means taking it off this list in the same change."
      >
        <ul className="flex list-disc flex-col gap-2 pl-5">
          {tokenPairs.flatMap((pair) =>
            themes.flatMap((theme) => {
              const gap = pair.knownGaps?.[theme]
              return gap === undefined
                ? []
                : [
                    <li key={`${pair.foreground}-${theme}`}>
                      {pair.foreground} on {pair.background}, {theme}: {gap}
                    </li>,
                  ]
            })
          )}
        </ul>
      </Section>
    </Page>
  )
}

const meta = { title: 'Tokens/Contrast', component: Contrast } satisfies Meta<
  typeof Contrast
>

export default meta

// Named as the title's last part, so the sidebar shows one entry for the page.
export const Entry: StoryObj<typeof meta> = { name: 'Contrast' }
