import { Pressable, Switch, View } from 'react-native'
import { useCSSVariable } from 'uniwind'

import { Text } from './text'

interface SwitchRowProps {
  readonly label: string
  /** A line under the label, such as what turning it on changes. */
  readonly detail?: string
  readonly value: boolean
  readonly onChange: (value: boolean) => void
  readonly testID?: string
}

/** A setting that is on or off; the whole row toggles it, and VoiceOver reads it as one switch. */
export function SwitchRow({
  label,
  detail,
  value,
  onChange,
  testID,
}: SwitchRowProps) {
  const accent = useCSSVariable('--color-accent')
  const border = useCSSVariable('--color-border')
  return (
    <Pressable
      testID={testID}
      accessibilityRole="switch"
      accessibilityLabel={detail === undefined ? label : `${label}, ${detail}`}
      accessibilityState={{ checked: value }}
      onPress={() => onChange(!value)}
      className="min-h-11 flex-row items-center gap-3 py-2 active:opacity-70"
    >
      <View className="flex-1 gap-0.5">
        <Text className="font-medium">{label}</Text>
        {detail === undefined ? null : <Text variant="caption">{detail}</Text>}
      </View>
      <View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        <Switch
          value={value}
          onValueChange={onChange}
          trackColor={{ true: String(accent), false: String(border) }}
        />
      </View>
    </Pressable>
  )
}
