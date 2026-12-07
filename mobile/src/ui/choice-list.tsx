import { Pressable, View } from 'react-native'

import { Text } from './text'

interface Choice<T extends string> {
  readonly value: T
  readonly title: string
  /** What choosing it means, in a sentence. */
  readonly detail: string
}

interface ChoiceListProps<T extends string> {
  /** The question the choices answer, read before them. */
  readonly label: string
  readonly choices: readonly Choice<T>[]
  readonly value: T
  readonly onChange: (value: T) => void
}

/**
 * Picks one of a few choices that each need a sentence to explain, such as a
 * Goal Event's Priority. The chosen one has a filled ring and a heavier
 * border, not only the accent colour.
 */
export function ChoiceList<T extends string>({
  label,
  choices,
  value,
  onChange,
}: ChoiceListProps<T>) {
  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={label}
      className="gap-2"
    >
      <Text className="font-semibold">{label}</Text>
      {choices.map((choice) => {
        const selected = choice.value === value
        return (
          <Pressable
            key={choice.value}
            accessibilityRole="radio"
            accessibilityLabel={`${choice.title}. ${choice.detail}`}
            accessibilityState={{ checked: selected }}
            onPress={() => onChange(choice.value)}
            className={`min-h-11 flex-row items-start gap-3 rounded-lg px-3.5 py-3 active:opacity-70 ${selected ? 'border-2 border-accent' : 'border border-border'}`}
          >
            <View
              className={`mt-0.5 size-5 rounded-full ${selected ? 'border-6 border-accent' : 'border-2 border-border'}`}
            />
            <View className="flex-1 gap-0.5">
              <Text className="font-semibold">{choice.title}</Text>
              <Text variant="caption">{choice.detail}</Text>
            </View>
          </Pressable>
        )
      })}
    </View>
  )
}
