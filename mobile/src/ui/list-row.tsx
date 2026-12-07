import { Pressable, useWindowDimensions, View } from 'react-native'

import { Icon } from './icon'
import { stacks } from './layout'
import { Text } from './text'

interface ListRowProps {
  readonly title: string
  /** A second line under the title, such as when or how long. */
  readonly detail?: string
  /** A short value at the end of the row, such as "in 10 weeks". */
  readonly value?: string
  /** Makes the row open something, and shows a chevron to say so. */
  readonly onPress?: () => void
  readonly testID?: string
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
  onPress,
  testID,
}: ListRowProps) {
  const { fontScale } = useWindowDimensions()
  const content = (
    <>
      <View
        className={`flex-1 gap-1 ${stacks(fontScale) ? '' : 'flex-row items-center'}`}
      >
        <View className="flex-1 gap-0.5">
          <Text className="font-medium">{title}</Text>
          {detail === undefined ? null : (
            <Text variant="caption">{detail}</Text>
          )}
        </View>
        {value === undefined ? null : <Text variant="caption">{value}</Text>}
      </View>
      {onPress === undefined ? null : (
        <Icon
          name="forward"
          className="size-4.5"
          colorClassName="accent-muted"
        />
      )}
    </>
  )
  const row = 'min-h-11 flex-row items-center gap-3 border-b border-border py-3'

  if (onPress === undefined)
    return (
      <View testID={testID} className={row}>
        {content}
      </View>
    )
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={[title, detail, value]
        .filter((part) => part !== undefined)
        .join(', ')}
      onPress={onPress}
      className={`${row} active:opacity-70`}
    >
      {content}
    </Pressable>
  )
}
