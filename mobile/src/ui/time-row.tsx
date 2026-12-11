import DateTimePicker, {
  DateTimePickerAndroid,
} from '@react-native-community/datetimepicker'
import { Platform, Pressable, View } from 'react-native'
import { useCSSVariable, useUniwind } from 'uniwind'

import { Icon } from './icon'
import { Stacking } from './stacking'
import { Text } from './text'

interface TimeRowProps {
  readonly label: string
  /** The time as `HH:MM` on the phone's clock, such as `07:30`. */
  readonly value: string
  /** Whether the time wheel is open under the row, on iOS. */
  readonly open: boolean
  readonly onToggle: () => void
  readonly onChange: (time: string) => void
  /** Drops the hairline under the last row of a list. */
  readonly last?: boolean
  readonly testID?: string
}

const dateAt = (time: string): Date => {
  const [hours = 0, minutes = 0] = time.split(':').map(Number)
  const at = new Date()
  at.setHours(hours, minutes, 0, 0)
  return at
}

const clockOf = (at: Date): string =>
  `${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}`

/**
 * A time of day in a list, which opens the system's time wheel: under
 * itself on iOS, and as the system's dialog on Android. At the accessibility
 * text sizes the time moves under its label instead of squeezing it.
 */
export function TimeRow({
  label,
  value,
  open,
  onToggle,
  onChange,
  last = false,
  testID,
}: TimeRowProps) {
  const { theme } = useUniwind()
  const accent = useCSSVariable('--color-accent')
  return (
    <View className={last && !open ? '' : 'border-b border-border'}>
      <Pressable
        testID={testID}
        accessibilityRole="button"
        accessibilityLabel={`${label}, ${value}`}
        accessibilityState={{ expanded: open }}
        onPress={() => {
          if (Platform.OS === 'android')
            DateTimePickerAndroid.open({
              value: dateAt(value),
              mode: 'time',
              is24Hour: true,
              onValueChange: (_, at) => onChange(clockOf(at)),
            })
          else onToggle()
        }}
        className="min-h-11 flex-row items-center gap-3 py-3 active:opacity-70"
      >
        <Stacking>
          {(stacked) => (
            <View
              className={`flex-1 gap-1 ${stacked ? '' : 'flex-row items-center'}`}
            >
              <Text className={`font-medium ${stacked ? '' : 'flex-1'}`}>
                {label}
              </Text>
              <Text className={`tabular-nums ${open ? 'text-accent' : ''}`}>
                {value}
              </Text>
            </View>
          )}
        </Stacking>
        <Icon name="clock" size={18} colorClassName="accent-muted" />
      </Pressable>
      {open ? (
        <DateTimePicker
          testID={testID === undefined ? undefined : `${testID}-wheel`}
          mode="time"
          display="spinner"
          value={dateAt(value)}
          // British English on every phone, as src/format does, so the wheel runs to 24 hours.
          locale="en-GB"
          is24Hour
          themeVariant={theme === 'dark' ? 'dark' : 'light'}
          accentColor={typeof accent === 'string' ? accent : undefined}
          onValueChange={(_, at) => onChange(clockOf(at))}
        />
      ) : null}
    </View>
  )
}
