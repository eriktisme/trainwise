import { Text as NativeText, Pressable, View } from 'react-native'

import { useDatabase } from '@/db/context'
import { saveChange } from '@/outbox/send'
import { Stacking } from '@/ui/stacking'
import { useSavedConfirmation } from '@/ui/saved'
import { Text } from '@/ui/text'

import { EFFORTS } from './effort'

/**
 * Asks how hard an Activity felt, in one optional tap, and saves it as a
 * Command, so it shows at once with or without signal. Tapping the chosen
 * one again takes it back.
 */
export function EffortForm({
  activityId,
  effort,
}: {
  readonly activityId: string
  readonly effort: number | null
}) {
  const db = useDatabase()
  const { confirm, mark } = useSavedConfirmation()
  const rate = (value: number) => {
    saveChange(db, {
      name: 'rateEffort',
      payload: { activityId, effort: value === effort ? null : value },
    })
    confirm()
  }
  return (
    // At the accessibility text sizes five in a row would break 10 in two, so each takes a row and says its words.
    <Stacking>
      {(stacked) => (
        <View testID="effort" className="gap-2">
          {/* Stacked, the check sits under the question, so the question keeps the screen's width. */}
          <View
            className={
              stacked
                ? 'items-start gap-1'
                : 'flex-row items-center justify-between gap-2'
            }
          >
            <Text variant="heading" className={stacked ? '' : 'flex-1'}>
              How hard did it feel?
            </Text>
            {mark}
          </View>
          <View
            accessibilityRole="radiogroup"
            accessibilityLabel="Effort, from 1 to 10"
            className={stacked ? 'gap-2' : 'flex-row gap-2'}
          >
            {EFFORTS.map(({ value, words }) => {
              const chosen = value === effort
              return (
                <Pressable
                  key={value}
                  testID={`effort-${value}`}
                  accessibilityRole="radio"
                  accessibilityLabel={`${value}, ${words}`}
                  accessibilityHint={
                    chosen ? 'Tap again to take it back.' : undefined
                  }
                  accessibilityState={{ checked: chosen }}
                  onPress={() => rate(value)}
                  // Stacked, they read as a list, so each starts at the left, wrapped or not.
                  className={`min-h-11 flex-1 justify-center rounded-lg border-2 py-2 active:opacity-70 ${stacked ? 'items-stretch px-3' : 'items-center px-1'} ${chosen ? 'border-accent bg-accent' : 'border-border'}`}
                >
                  {/* Plain text, since the role's own colour would fight the chosen one's. */}
                  <NativeText
                    className={`${stacked ? 'text-left' : 'text-center'} font-sans text-md tabular-nums ${chosen ? 'font-semibold text-accent-foreground' : 'font-medium text-foreground'}`}
                  >
                    {stacked ? `${value} · ${words}` : value}
                  </NativeText>
                </Pressable>
              )
            })}
          </View>
          {/* The words are in each choice's label, so VoiceOver skips this line. */}
          {stacked ? null : (
            <View
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
              className="flex-row justify-between"
            >
              <Text variant="caption">Easy</Text>
              <Text variant="caption">Hardest</Text>
            </View>
          )}
          <Text variant="caption">
            Optional, one tap. Kept as your view, beside what the watch
            measured.
          </Text>
        </View>
      )}
    </Stacking>
  )
}
