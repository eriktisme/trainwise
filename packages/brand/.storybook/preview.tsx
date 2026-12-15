import type { Preview } from '@storybook/react-vite'

import '../src/book/brandbook.css'

const preview: Preview = {
  parameters: {
    layout: 'fullscreen',
    options: {
      storySort: {
        order: [
          'Brand',
          ['Read me first', 'Logo', 'Voice'],
          'Tokens',
          ['Colour', 'Contrast', 'Type', 'Shape and space'],
        ],
      },
    },
  },
}

export default preview
