import { ActionSheetIOS, Alert, Platform } from 'react-native'

/** Something a person can do to a row besides opening it, such as pinning a Conversation. */
export interface RowAction {
  readonly label: string
  readonly onPress: () => void
  /** Destroys something for good, so it shows in red. */
  readonly destructive?: boolean
}

/** Shows a row's actions as the system's own menu, titled with the row, with Cancel last. */
export const showRowActions = (
  title: string,
  actions: readonly RowAction[]
): void => {
  if (Platform.OS === 'ios') {
    ActionSheetIOS.showActionSheetWithOptions(
      {
        title,
        options: [...actions.map(({ label }) => label), 'Cancel'],
        cancelButtonIndex: actions.length,
        destructiveButtonIndex: actions.flatMap(({ destructive }, at) =>
          destructive === true ? [at] : []
        ),
      },
      (chosen) => actions[chosen]?.onPress()
    )
    return
  }
  // Android's dialog holds three buttons, and a tap outside it cancels.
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
