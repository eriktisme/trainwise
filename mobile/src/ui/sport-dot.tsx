import { Text, View } from 'react-native'

export type Sport = 'running' | 'cycling' | 'strength' | 'mobility'

/*
 * Each Sport keeps its colour from src/global.css. Mobility has no colour
 * token yet, so it borrows the muted grey until it is given one.
 */
const SPORTS: Record<Sport, { readonly name: string; readonly dot: string }> = {
  running: { name: 'Running', dot: 'bg-run' },
  cycling: { name: 'Cycling', dot: 'bg-ride' },
  strength: { name: 'Strength', dot: 'bg-strength' },
  mobility: { name: 'Mobility', dot: 'bg-muted' },
}

/**
 * A Sport's colour with its name beside it, so nobody has to tell the
 * colours apart to know which Sport it is.
 */
export function SportDot({ sport }: { readonly sport: Sport }) {
  const { name, dot } = SPORTS[sport]
  return (
    <View className="flex-row items-center gap-1.5">
      <View className={`size-2 rounded-full ${dot}`} />
      <Text className="font-sans text-sm text-muted">{name}</Text>
    </View>
  )
}
