import { readFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

import type { StorybookConfig } from '@storybook/react-vite'
import tailwindcss from '@tailwindcss/vite'

import { parseColours } from '../src/lib/theme-css'

const inter = dirname(
  fileURLToPath(import.meta.resolve('@expo-google-fonts/inter/package.json'))
)

const colours = parseColours(
  readFileSync(new URL('../src/quiet.css', import.meta.url), 'utf8')
)

const interFace = (weight: number, name: string) =>
  `@font-face{font-family:Inter;font-weight:${weight};src:url('./fonts/inter/${weight}${name}/Inter_${weight}${name}.ttf')}`

const config: StorybookConfig = {
  framework: '@storybook/react-vite',
  stories: ['../src/stories/*.stories.tsx'],
  // Storybook 11 sorts the index here; the first entry is where the root URL lands.
  storySorts: [
    {
      order: [
        'Brand',
        ['Read me first', 'Logo', 'Voice'],
        'Tokens',
        ['Colour', 'Contrast', 'Type', 'Shape and space'],
      ],
    },
  ],
  // The same Inter files the app builds in, and the logo files, served as they are.
  staticDirs: [
    { from: inter, to: '/fonts/inter' },
    { from: '../src/logo', to: '/logo' },
  ],
  core: { disableTelemetry: true, disableWhatsNewNotifications: true },
  // These are pages to read, not components to try, so the onboarding and the addon panels have nothing to offer.
  features: {
    sidebarOnboardingChecklist: false,
    menuOnboardingChecklist: false,
    controls: false,
    actions: false,
    interactions: false,
    backgrounds: false,
    viewport: false,
    measure: false,
    outline: false,
  },
  // The manager's bundler cannot read CSS as text, so it gets the light colours parsed here.
  managerHead: (head = '') => `${head}
    <link rel="icon" type="image/svg+xml" href="./logo/favicon.svg" />
    <style>${[
      [400, 'Regular'],
      [500, 'Medium'],
      [600, 'SemiBold'],
      [700, 'Bold'],
    ]
      .map(([weight, name]) => interFace(weight as number, name as string))
      .join('')}</style>
    <script>window.QUIET_LIGHT = ${JSON.stringify(colours.light)}</script>`,
  viteFinal: (vite) => ({
    ...vite,
    plugins: [...(vite.plugins ?? []), tailwindcss()],
  }),
}

export default config
