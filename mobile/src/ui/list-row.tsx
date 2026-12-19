import { Pressable, View } from 'react-native'

import { Icon } from './icon'
import type { RowAction } from './row-actions'
import { RowMenu } from './row-menu'
import { Stacking } from './stacking'
import { Text } from './text'

interface ListRowProps {
  readonly title: string
  /** A second line under the title, such as when or how long. */
  readonly detail?: string
  /** A short value at the end of the row, such as "in 10 weeks". */
  readonly value?: string
  /** Shows the value in the body text, for a number the row is about, such as a Threshold. */
  readonly strong?: boolean
  /** Makes the row open something or act; `ends` says which. */
  readonly onPress?: () => void
  /**
   * What the end of a row with `onPress` shows: a chevron for a screen in
   * the app, an arrow out of a box for another app or site, or nothing for
   * an action such as signing out. A chevron unless said.
   */
  readonly ends?: 'screen' | 'elsewhere' | 'action'
  /** What opening it does, when the title alone does not say, such as leaving the app. */
  readonly hint?: string
  /** Drops the hairline under the last row of a list inside a border. */
  readonly last?: boolean
  readonly testID?: string
  /** What VoiceOver reads, when the shown words alone would mislead it. */
  readonly accessibilityLabel?: string
  /** Draws the title in the danger colour, for a row that erases something. */
  readonly danger?: boolean
  /** What else a row with `onPress` can do, offered on a long press and to VoiceOver and TalkBack as actions. */
  readonly actions?: readonly RowAction[]
}

/**
 * One line in a list, separated from the next by a hairline. At the
 * accessibility text sizes the value moves under the title instead of
 * squeezing it.
 */
export function ListRow({
  title,
  detail,
  value,
  strong = false,
  onPress,
  ends = 'screen',
  hint,
  last = false,
  testID,
  accessibilityLabel,
  danger = false,
  actions = [],
}: ListRowProps) {
  const content = (
    <>
      <Stacking>
        {(stacked) => (
          <View
            className={`flex-1 gap-1 ${stacked ? '' : 'flex-row items-center'}`}
          >
            {/* Only a row shares out its width; stacked, a growing column has no height to fill, and in a swipe row it grew without end. */}
            <View className={`gap-0.5 ${stacked ? '' : 'flex-1'}`}>
              <Text
                className="font-medium"
                tone={danger ? 'danger' : undefined}
              >
                {title}
              </Text>
              {detail === undefined ? null : (
                <Text variant="caption">{detail}</Text>
              )}
            </View>
            {value === undefined ? null : strong ? (
              <Text className="font-semibold tabular-nums">{value}</Text>
            ) : (
              <Text variant="caption">{value}</Text>
            )}
          </View>
        )}
      </Stacking>
      {onPress === undefined || ends === 'action' ? null : (
        <Icon
          name={ends === 'elsewhere' ? 'external' : 'forward'}
          size={18}
          colorClassName="accent-muted"
        />
      )}
    </>
  )
  const row = `min-h-11 flex-row items-center gap-3 py-3 ${last ? '' : 'border-b border-border'}`

  if (onPress === undefined)
    return (
      <View testID={testID} className={row}>
        {content}
      </View>
    )
  const pressable = (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={
        accessibilityLabel ??
        [title, detail, value].filter((part) => part !== undefined).join(', ')
      }
      accessibilityHint={hint}
      accessibilityActions={actions.map(({ label }) => ({
        name: label,
        label,
      }))}
      onAccessibilityAction={({ nativeEvent }) =>
        actions.find(({ label }) => label === nativeEvent.actionName)?.onPress()
      }
      onPress={onPress}
      className={`${row} active:opacity-70`}
    >
      {content}
    </Pressable>
  )
  return (
    <RowMenu title={title} actions={actions}>
      {pressable}
    </RowMenu>
  )
}
