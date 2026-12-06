import { AuthView } from '@clerk/expo/native-components'
import { View } from 'react-native'

// Clerk's native sign-in and sign-up, with Apple, Google and email as the dashboard enables them.
export default function SignIn() {
  return (
    <View testID="sign-in" className="flex-1 bg-background">
      <AuthView />
    </View>
  )
}
