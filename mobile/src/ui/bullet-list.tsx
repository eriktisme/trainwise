import { View } from 'react-native'

import { Text } from './text'

interface BulletListProps {
  /** What the points are about, read before them. */
  readonly title: string
  readonly items: readonly string[]
}

/** A few short points under a small heading, which VoiceOver reads as one passage. */
export function BulletList({ title, items }: BulletListProps) {
  return (
    <View
      accessible
      accessibilityLabel={`${title}. ${items.join('. ')}`}
      className="gap-1.5"
    >
      <Text variant="label">{title}</Text>
      {items.map((item) => (
        <View key={item} className="flex-row gap-2">
          <Text accessibilityElementsHidden>•</Text>
          <Text className="flex-1">{item}</Text>
        </View>
      ))}
    </View>
  )
}
