import Storage from 'expo-sqlite/kv-store'

/** Setup's steps, in order, as the first screen lists them. */
export const SETUP_STEPS = [
  'Agree to how TrainWise uses your data',
  'Connect Intervals.icu',
  'Check your thresholds while your history comes in',
  'Choose what you train',
  'Say when you can train',
  'Say whether TrainWise may learn how you use the app',
] as const

/** Where a step of Setup is, for its step bar. */
export const stepOf = (at: number) => ({ at, of: SETUP_STEPS.length })

// Kept outside the person's database, so a restart halfway through Setup still knows it began on this phone.
const keyOf = (userId: string) => `setup began ${userId}`

/** Notes that this person agreed in Setup's first step, rather than having set up before it asked. */
export const noteSetupBegan = (userId: string): void =>
  Storage.setItemSync(keyOf(userId), 'yes')

/** Notes that Setup is over, so a step asked again later, after its words change, shows no step bar. */
export const noteSetupEnded = (userId: string): void => {
  Storage.removeItemSync(keyOf(userId))
}

/** Whether this person is going through Setup on this phone, so its last step shows the step bar. */
export const inSetup = (userId: string): boolean =>
  Storage.getItemSync(keyOf(userId)) !== null
