import { Text, View } from 'react-native'

export type Sport = 'running' | 'cycling' | 'strength' | 'mobility'

/**
 * What a Sport is called on screen. Running and cycling read as Run and
 * Ride, the shorter words athletes use, as GLOSSARY.md notes; code and the
 * Coach's tools keep running and cycling.
 */
export const sportLabel: Record<Sport, string> = {
  running: 'Run',
  cycling: 'Ride',
  strength: 'Strength',
  mobility: 'Mobility',
}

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
