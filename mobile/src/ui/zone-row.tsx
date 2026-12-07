import { useWindowDimensions, View } from 'react-native'

import type { ZoneBand } from '@/thresholds/describe'

import { stacks } from './layout'
import { Text } from './text'
import { ZoneChip } from './zone-chip'

interface ZoneRowProps {
  readonly band: ZoneBand
  /** Drops the hairline under the last zone. */
  readonly last?: boolean
}

/**
 * One zone in a list: its chip, its name when the chip does not already say
 * it, and the band it covers, read aloud once as words. At the accessibility
 * text sizes the band moves under the name.
 */
export function ZoneRow({ band, last = false }: ZoneRowProps) {
  const { fontScale } = useWindowDimensions()
  return (
    <View
      accessible
      accessibilityLabel={`${band.spokenName}, ${band.spokenRange}`}
      className={`min-h-9 flex-row items-center gap-2.5 py-1.5 ${last ? '' : 'border-b border-border'}`}
    >
      <ZoneChip shade={band.shade} badge={band.badge} />
      <View
        className={`flex-1 gap-0.5 ${stacks(fontScale) ? '' : 'flex-row items-center'}`}
      >
        <Text className="flex-1">{band.name ?? ''}</Text>
        <Text className="font-semibold tabular-nums">{band.range}</Text>
      </View>
    </View>
  )
}
