import { router } from 'expo-router'
import { View } from 'react-native'

import { Icon } from '@/ui/icon'
import { ListRow } from '@/ui/list-row'
import { Text } from '@/ui/text'

import type { Headline } from './headline'
import type { Section, SectionRow } from './sections'

export const SECTION_TITLES: Record<Section, string> = {
  forecasts: 'Forecasts',
  'what-to-work-on': 'What to work on',
  bests: 'Bests',
  'getting-fitter': 'Getting fitter',
  'easy-and-hard': 'Easy and hard',
  'fitness-and-fatigue': 'Fitness and fatigue',
}

/** A row on the index, with the screen it opens; its link says the index was the way in. */
export interface IndexRow extends SectionRow {
  readonly pathname:
    | '/forecasts'
    | '/what-to-work-on'
    | '/bests'
    | '/getting-fitter'
    | '/easy-and-hard'
    | '/fitness-and-fatigue'
}

/** The month's clearest good news, on a soft green card that never shows what got worse. */
export function HeadlineCard({ headline }: { readonly headline: Headline }) {
  return (
    <View
      testID="progress-headline"
      accessible
      accessibilityLabel={`${headline.when}: ${headline.facts.join(', ')}`}
      className="gap-2 rounded-2xl bg-positive-soft p-4"
    >
      <View className="flex-row items-start gap-2">
        <Icon
          name="celebrate"
          size={20}
          line="label"
          colorClassName="accent-positive"
        />
        <Text variant="label" tone="positive">
          {headline.when}
        </Text>
      </View>
      <View className="gap-1">
        {headline.facts.map((fact) => (
          <Text key={fact} className="font-semibold tabular-nums">
            {fact}
          </Text>
        ))}
      </View>
    </View>
  )
}

/** The sections with data, in their fixed order, each opening its own screen. */
export function SectionRows({ rows }: { readonly rows: readonly IndexRow[] }) {
  return (
    <View testID="progress-sections">
      {rows.map((row, index) => (
        <ListRow
          key={row.section}
          testID={`progress-${row.section}`}
          title={SECTION_TITLES[row.section]}
          detail={row.line}
          last={index === rows.length - 1}
          onPress={() =>
            router.push({
              pathname: row.pathname,
              params: { from: 'progress' },
            })
          }
        />
      ))}
    </View>
  )
}
