import { Text, View } from 'react-native'

export type Zone = 1 | 2 | 3 | 4 | 5

// Written out in full, so Tailwind finds every class in the source.
const ZONES: Record<Zone, { readonly box: string; readonly label: string }> = {
  1: { box: 'bg-zone-1', label: 'text-zone-1-foreground' },
  2: { box: 'bg-zone-2', label: 'text-zone-2-foreground' },
  3: { box: 'bg-zone-3', label: 'text-zone-3-foreground' },
  4: { box: 'bg-zone-4', label: 'text-zone-4-foreground' },
  5: { box: 'bg-zone-5', label: 'text-zone-5-foreground' },
}

/**
 * A Zone as a pill that darkens with intensity and always carries its
 * number, so the shade is a help rather than the message.
 */
export function ZoneChip({ zone }: { readonly zone: Zone }) {
  const { box, label } = ZONES[zone]
  return (
    <View
      accessible
      accessibilityLabel={`Zone ${zone}`}
      className={`self-start rounded-full px-2 py-0.5 ${box}`}
    >
      <Text className={`font-sans text-xs font-semibold ${label}`}>
        Z{zone}
      </Text>
    </View>
  )
}
