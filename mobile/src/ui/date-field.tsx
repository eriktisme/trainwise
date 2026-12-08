import DateTimePicker, {
  DateTimePickerAndroid,
} from '@react-native-community/datetimepicker'
import { Keyboard, Platform, Pressable, View } from 'react-native'
import { useCSSVariable, useUniwind } from 'uniwind'

import { FieldProblem } from './field-problem'
import { Icon } from './icon'
import { Text } from './text'

interface DateFieldProps {
  readonly label: string
  /** The chosen day, or null before one is chosen. */
  readonly value: Date | null
  /** The chosen day in words, such as "4 October 2027". */
  readonly valueText: string | null
  /** The day the calendar opens on until one is chosen, such as today. */
  readonly initial: Date
  /** Whether the calendar is open under the field. */
  readonly open: boolean
  readonly onToggle: () => void
  readonly onChange: (day: Date) => void
  readonly minimumDate?: Date
  readonly maximumDate?: Date
  readonly problem?: string
  readonly testID?: string
}

/**
 * A day to choose, shown in words, that opens the system calendar: under
 * itself on iOS, and as the system's dialog on Android, which has no inline
 * calendar.
 */
export function DateField({
  label,
  value,
  valueText,
  initial,
  open,
  onToggle,
  onChange,
  minimumDate,
  maximumDate,
  problem,
  testID,
}: DateFieldProps) {
  const { theme } = useUniwind()
  const accent = useCSSVariable('--color-accent')
  return (
    <View className="gap-1.5">
      <Text variant="label">{label}</Text>
      <Pressable
        testID={testID}
        accessibilityRole="button"
        accessibilityLabel={[label, valueText ?? 'not chosen', problem]
          .filter((part) => part !== undefined)
          .join(', ')}
        accessibilityState={{ expanded: open }}
        onPress={() => {
          // The keyboard would cover the calendar that opens below.
          Keyboard.dismiss()
          if (Platform.OS === 'android')
            DateTimePickerAndroid.open({
              value: value ?? initial,
              mode: 'date',
              minimumDate,
              maximumDate,
              onValueChange: (_, day) => onChange(day),
            })
          else onToggle()
        }}
        className={`min-h-11 flex-row items-center gap-2 rounded-lg border bg-surface px-3 py-2.5 active:opacity-70 ${problem === undefined ? 'border-border' : 'border-caution'}`}
      >
        <Text
          tone={valueText === null ? 'muted' : 'foreground'}
          className="flex-1"
        >
          {valueText ?? 'Choose a day'}
        </Text>
        <Icon name="plan" className="size-4.5" colorClassName="accent-muted" />
      </Pressable>
      {problem === undefined ? null : <FieldProblem message={problem} />}
      {open ? (
        <DateTimePicker
          testID={testID === undefined ? undefined : `${testID}-calendar`}
          mode="date"
          display="inline"
          value={value ?? initial}
          // British English on every phone, as src/format does.
          locale="en-GB"
          minimumDate={minimumDate}
          maximumDate={maximumDate}
          themeVariant={theme === 'dark' ? 'dark' : 'light'}
          accentColor={typeof accent === 'string' ? accent : undefined}
          onValueChange={(_, day) => onChange(day)}
        />
      ) : null}
    </View>
  )
}
