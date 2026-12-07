import { View } from 'react-native'

import { Icon } from './icon'
import { Text } from './text'

/** What is wrong with a field, marked by an icon and words as well as colour. */
export function FieldProblem({ message }: { readonly message: string }) {
  return (
    <View className="flex-row gap-1.5">
      <Icon
        name="caution"
        className="mt-0.5 size-4"
        colorClassName="accent-caution"
      />
      <Text variant="caption" tone="foreground" className="flex-1">
        {message}
      </Text>
    </View>
  )
}
