import { Pressable, useWindowDimensions, View } from 'react-native'

import { FieldProblem } from './field-problem'
import { markSize } from './layout'
import { Text } from './text'

// The body text's line height in points at the default size, from @repo/brand's quiet.css, so the ring centres on the title's first line.
const BODY_LINE = 22

interface Choice<T extends string> {
  readonly value: T
  readonly title: string
  /** What choosing it means, in a sentence, where the title alone does not say. */
  readonly detail?: string
  readonly testID?: string
}

interface ChoiceListProps<T extends string> {
  /** The question the choices answer, read before them. */
  readonly label: string
  readonly choices: readonly Choice<T>[]
  /** Undefined while nothing is chosen, where no choice is a safe default. */
  readonly value: T | undefined
  readonly onChange: (value: T) => void
  readonly problem?: string
}

/**
 * Picks one of a few choices, such as a Goal Event's Priority or what a
 * doctor allows. The chosen one has a filled ring, not only the accent
 * colour, and every border keeps one width so nothing shifts when it moves.
 */
export function ChoiceList<T extends string>({
  label,
  choices,
  value,
  onChange,
  problem,
}: ChoiceListProps<T>) {
  const { fontScale } = useWindowDimensions()
  const ring = markSize(20, fontScale)
  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={label}
      className="gap-2"
    >
      <Text className="font-semibold">{label}</Text>
      {problem === undefined ? null : <FieldProblem message={problem} />}
      {choices.map((choice) => {
        const selected = choice.value === value
        return (
          <Pressable
            key={choice.value}
            testID={choice.testID}
            accessibilityRole="radio"
            accessibilityLabel={
              choice.detail === undefined
                ? choice.title
                : `${choice.title}. ${choice.detail}`
            }
            accessibilityState={{ checked: selected }}
            onPress={() => onChange(choice.value)}
            className={`min-h-11 flex-row items-start gap-3 rounded-lg border-2 px-3.5 py-3 active:opacity-70 ${selected ? 'border-accent bg-accent-soft' : 'border-border'}`}
          >
            <View
              style={{
                width: ring,
                height: ring,
                borderWidth: selected ? markSize(6, fontScale) : 2,
                marginTop: (BODY_LINE * fontScale - ring) / 2,
              }}
              className={`rounded-full ${selected ? 'border-accent' : 'border-border'}`}
            />
            <View className="flex-1 gap-0.5">
              <Text className="font-semibold">{choice.title}</Text>
              {choice.detail === undefined ? null : (
                <Text variant="caption">{choice.detail}</Text>
              )}
            </View>
          </Pressable>
        )
      })}
    </View>
  )
}
