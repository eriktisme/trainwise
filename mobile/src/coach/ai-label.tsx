import { Text as NativeText, View } from 'react-native'

/** The small outlined "AI" beside the Coach's name, so nobody mistakes it for a person. */
export function AiLabel() {
  return (
    <View
      accessible
      accessibilityLabel="An AI"
      className="self-center rounded-full border border-border px-2 py-0.5"
    >
      <NativeText
        maxFontSizeMultiplier={1.5}
        className="font-sans text-xs font-semibold text-muted"
      >
        AI
      </NativeText>
    </View>
  )
}
