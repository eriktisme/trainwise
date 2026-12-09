import { View } from 'react-native'

import { LoadingState } from '@/ui/states'

/**
 * What a phone shows until its first Update, such as after a reinstall or on
 * a second phone: only that Update says whether setup must ask anything, so
 * nothing opens that it might have to take away again.
 */
export default function FirstUpdateScreen() {
  return (
    <View
      testID="first-update"
      className="flex-1 justify-center bg-background px-4 pt-safe pb-safe"
    >
      <LoadingState label="Checking TrainWise for what you saved before" />
    </View>
  )
}
