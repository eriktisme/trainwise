import type { ButtonProps } from '@expo/ui/swift-ui'
import { Alert } from 'react-native'

/** Something a person can do to a row besides opening it, such as pinning a Conversation. */
export interface RowAction {
  readonly label: string
  readonly onPress: () => void
  /** Destroys something for good, so it shows in red. */
  readonly destructive?: boolean
  /** The SF Symbol iOS's context menu shows beside the label. */
  readonly symbol?: ButtonProps['systemImage']
}

/** Shows a row's actions as a dialog titled with the row; Android's holds three buttons, and a tap outside it cancels. */
export const showRowActions = (
  title: string,
  actions: readonly RowAction[]
): void => {
  Alert.alert(
    title,
    undefined,
    actions.slice(0, 3).map(({ label, onPress, destructive }) => ({
      text: label,
      onPress,
      style: destructive === true ? 'destructive' : 'default',
    })),
    { cancelable: true }
  )
}
