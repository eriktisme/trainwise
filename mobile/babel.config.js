// Inlines the phone database's .sql migrations, which src/db/migrations/migrations.js imports.
module.exports = (api) => {
  api.cache(true)
  return {
    presets: ['babel-preset-expo'],
    plugins: [['inline-import', { extensions: ['.sql'] }]],
  }
}
