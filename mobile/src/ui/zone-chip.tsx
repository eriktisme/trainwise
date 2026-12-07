import { Text, View } from 'react-native'

// Written out in full, so Tailwind finds every class in the source.
const SHADES = [
  { box: 'bg-zone-1', label: 'text-zone-1-foreground' },
  { box: 'bg-zone-2', label: 'text-zone-2-foreground' },
  { box: 'bg-zone-3', label: 'text-zone-3-foreground' },
  { box: 'bg-zone-4', label: 'text-zone-4-foreground' },
  { box: 'bg-zone-5', label: 'text-zone-5-foreground' },
  { box: 'bg-zone-6', label: 'text-zone-6-foreground' },
  { box: 'bg-zone-7', label: 'text-zone-7-foreground' },
] as const

interface ZoneChipProps {
  /** Its place, numbered from 1, easiest first. */
  readonly shade: number
  /** What it says, such as "Z2" or "Z5a". */
  readonly badge: string
}

/**
 * A zone as a pill that darkens with intensity and always carries its
 * badge, so the shade is a help rather than the message. Seven shades cover
 * Intervals.icu's default zones; any beyond share the darkest. The row it
 * sits in says its name, so the chip itself is not read aloud.
 */
export function ZoneChip({ shade, badge }: ZoneChipProps) {
  const { box, label } =
    SHADES[Math.min(Math.max(shade, 1), SHADES.length) - 1] ?? SHADES[0]
  return (
    <View
      className={`min-w-10 items-center self-start rounded-full px-2 py-0.5 ${box}`}
    >
      <Text className={`font-sans text-xs font-semibold ${label}`}>
        {badge}
      </Text>
    </View>
  )
}
