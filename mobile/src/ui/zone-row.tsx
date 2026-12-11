import { View } from 'react-native'

import type { ZoneBand } from '@/thresholds/describe'

import { Stacking } from './stacking'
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
 * text sizes the chip, name and band each take a line.
 */
export function ZoneRow({ band, last = false }: ZoneRowProps) {
  return (
    <Stacking>
      {(stacked) => (
        <View
          accessible
          accessibilityLabel={`${band.spokenName}, ${band.spokenRange}`}
          className={`min-h-9 py-1.5 ${stacked ? 'gap-1' : 'flex-row items-center gap-2.5'} ${last ? '' : 'border-b border-border'}`}
        >
          <ZoneChip shade={band.shade} badge={band.badge} />
          {band.name === null ? null : (
            <Text className={stacked ? '' : 'flex-1'}>{band.name}</Text>
          )}
          <Text
            className={`font-semibold tabular-nums ${stacked || band.name !== null ? '' : 'ml-auto'}`}
          >
            {band.range}
          </Text>
        </View>
      )}
    </Stacking>
  )
}
