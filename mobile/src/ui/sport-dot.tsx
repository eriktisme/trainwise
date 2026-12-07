import { Text, View } from 'react-native'

import { type Sport, sportLabel } from './sport'

/*
 * Each Sport's colour from src/global.css. Mobility keeps the muted grey by
 * choice rather than getting a fourth sport colour: its name always sits
 * beside the dot and says which Sport it is, so the grey only has to stay
 * out of the way of the three sport colours.
 */
const DOTS: Record<Sport, string> = {
  running: 'bg-run',
  cycling: 'bg-ride',
  strength: 'bg-strength',
  mobility: 'bg-muted',
}

/**
 * A Sport's colour with its name beside it, so nobody has to tell the
 * colours apart to know which Sport it is.
 */
export function SportDot({ sport }: { readonly sport: Sport }) {
  return (
    <View className="flex-row items-center gap-1.5">
      <View className={`size-2 rounded-full ${DOTS[sport]}`} />
      <Text className="font-sans text-sm text-muted">{sportLabel[sport]}</Text>
    </View>
  )
}
