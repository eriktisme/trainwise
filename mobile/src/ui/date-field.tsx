import DateTimePicker, {
  DateTimePickerAndroid,
} from '@react-native-community/datetimepicker'
import { useRef } from 'react'
import {
  type HostInstance,
  Keyboard,
  Platform,
  Pressable,
  View,
} from 'react-native'
import { useCSSVariable, useUniwind } from 'uniwind'

import { useShowWhenOpened } from './above-keyboard'
import { FieldProblem } from './field-problem'
import { Icon } from './icon'
import { Stacking } from './stacking'
import { Text } from './text'

interface DateFieldProps {
  readonly label: string
  /** The chosen day, or null before one is chosen. */
  readonly value: Date | null
  /** The chosen day in words, such as "4 October 2027". */
  readonly valueText: string | null
  /**
   * The day the calendar opens on until one is chosen, such as today. iOS's
   * calendar reports only a change, so on iOS choose this day as it opens, or
   * the day it opens on cannot be chosen.
   */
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
 *
 * At the accessibility text sizes iOS's calendar grows wider than the screen,
 * cutting off Saturday and the next month's arrow, and sizes itself whatever
 * width it is given. There it opens as the date wheels instead, which keep
 * their width at every text size, so every day can be reached with the same
 * one tap.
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
  const showWhenOpened = useShowWhenOpened()
  const picker = useRef<HostInstance>(null)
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
        <Icon name="plan" size={18} colorClassName="accent-muted" />
      </Pressable>
      {problem === undefined ? null : <FieldProblem message={problem} />}
      {open ? (
        // The picker takes its own width, so it is centred under the field.
        // At the largest text sizes the chosen day can fill the field over
        // several lines and push the wheels' chosen row off the screen, so it
        // scrolls into view as it opens.
        <View
          className="items-center"
          ref={picker}
          onLayout={() => {
            if (picker.current !== null) showWhenOpened(picker.current)
          }}
        >
          <Stacking>
            {(stacked) => (
              <DateTimePicker
                testID={testID === undefined ? undefined : `${testID}-calendar`}
                mode="date"
                display={stacked ? 'spinner' : 'inline'}
                value={value ?? initial}
                // British English on every phone, as src/format does.
                locale="en-GB"
                minimumDate={minimumDate}
                maximumDate={maximumDate}
                themeVariant={theme === 'dark' ? 'dark' : 'light'}
                accentColor={typeof accent === 'string' ? accent : undefined}
                onValueChange={(_, day) => onChange(day)}
              />
            )}
          </Stacking>
        </View>
      ) : null}
    </View>
  )
}
