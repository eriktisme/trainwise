import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import type { StorybookConfig } from '@storybook/react-vite'
import tailwindcss from '@tailwindcss/vite'

const inter = join(
  dirname(
    fileURLToPath(import.meta.resolve('@expo-google-fonts/inter/package.json'))
  )
)

const config: StorybookConfig = {
  framework: '@storybook/react-vite',
  stories: ['../src/stories/*.stories.tsx'],
  // The same Inter files the app builds in, served with the names the font package gives them.
  staticDirs: [{ from: inter, to: '/fonts/inter' }],
  core: { disableTelemetry: true },
  viteFinal: (vite) => ({
    ...vite,
    plugins: [...(vite.plugins ?? []), tailwindcss()],
  }),
}

export default config
