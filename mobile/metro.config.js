const { getSentryExpoConfig } = require('@sentry/react-native/metro')
const { withUniwindConfig } = require('uniwind/metro')

// Uniwind must be the outermost wrapper.
module.exports = withUniwindConfig(getSentryExpoConfig(__dirname), {
  cssEntryFile: './src/global.css',
  dtsFile: './src/uniwind-types.d.ts',
})
