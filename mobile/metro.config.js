const { getSentryExpoConfig } = require('@sentry/react-native/metro')
const { withUniwindConfig } = require('uniwind/metro')

const config = getSentryExpoConfig(__dirname)
// The phone database's migrations, inlined by babel.config.js.
config.resolver.sourceExts.push('sql')

// Uniwind must be the outermost wrapper.
module.exports = withUniwindConfig(config, {
  cssEntryFile: './src/global.css',
  dtsFile: './src/uniwind-types.d.ts',
})
