import { TextInput, type TextInputProps } from 'react-native'

import { AboveKeyboard, useRevealOnFocus } from './above-keyboard'
import { FieldProblem } from './field-problem'
import { Text } from './text'

interface TextFieldProps {
  readonly label: string
  /**
   * What the field starts with; the field keeps what is typed after that, and
   * only reads this again when it is created afresh, as inside `Stacking` when
   * the text size flips. A form that may remount it passes what was typed.
   */
  readonly defaultValue: string
  readonly onChangeText: (text: string) => void
  /** A line under the field, such as how to fill it in or what was understood. */
  readonly hint?: string
  /** What is wrong with what was typed, which replaces the hint. */
  readonly problem?: string
  /** An example, written as one, such as "e.g. 21.1", so it never passes for something typed. */
  readonly placeholder?: string
  readonly keyboardType?: TextInputProps['keyboardType']
  /** Moves on to the next field from the keyboard's Next key, which the keyboard may cover at the largest text size. */
  readonly onNext?: () => void
  /** Called as the field takes the keyboard. */
  readonly onFocus?: () => void
  readonly testID?: string
}

/**
 * A labelled box to type in, at least 44 points tall. It keeps its own text,
 * so a form reads it from `onChangeText` rather than holding it in state.
 */
export function TextField({
  label,
  defaultValue,
  onChangeText,
  hint,
  problem,
  placeholder,
  keyboardType,
  onNext,
  onFocus,
  testID,
}: TextFieldProps) {
  const revealOnFocus = useRevealOnFocus()
  return (
    <AboveKeyboard className="gap-1.5">
      <Text variant="label">{label}</Text>
      <TextInput
        testID={testID}
        accessibilityLabel={
          problem === undefined ? label : `${label}, ${problem}`
        }
        accessibilityHint={problem === undefined ? hint : undefined}
        defaultValue={defaultValue}
        onChangeText={onChangeText}
        placeholder={placeholder}
        keyboardType={keyboardType}
        returnKeyType={onNext === undefined ? undefined : 'next'}
        onSubmitEditing={onNext}
        autoCorrect={false}
        onFocus={() => {
          revealOnFocus()
          onFocus?.()
        }}
        // Font size without the role's line height: iOS draws a TextInput's text lower when it has one and is not focused.
        className={`min-h-11 rounded-lg border bg-surface px-3 py-2.5 font-sans text-(length:--text-base) text-foreground ${problem === undefined ? 'border-border' : 'border-caution'}`}
        placeholderTextColorClassName="accent-muted"
        cursorColorClassName="accent-accent"
        selectionColorClassName="accent-accent"
      />
      {problem === undefined ? (
        hint === undefined ? null : (
          <Text variant="caption">{hint}</Text>
        )
      ) : (
        <FieldProblem message={problem} />
      )}
    </AboveKeyboard>
  )
}
