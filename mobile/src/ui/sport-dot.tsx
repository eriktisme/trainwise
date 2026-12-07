import { Text, View } from 'react-native'

import { SPORT_FILLS, type Sport, sportLabel } from './sport'

/**
 * A Sport's colour with its name beside it, so nobody has to tell the
 * colours apart to know which Sport it is.
 */
export function SportDot({ sport }: { readonly sport: Sport }) {
  return (
    <View className="flex-row items-center gap-1.5">
      <View className={`size-2 rounded-full ${SPORT_FILLS[sport]}`} />
      <Text className="font-sans text-sm text-muted">{sportLabel[sport]}</Text>
    </View>
  )
}
