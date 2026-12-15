import { addons } from 'storybook/manager-api'
import { create } from 'storybook/theming'

// Set in main.ts's managerHead from quiet.css, so the manager adds no colour of its own.
const quiet =
  (globalThis as { QUIET_LIGHT?: Record<string, string> }).QUIET_LIGHT ?? {}

addons.setConfig({
  // A page has no controls or actions to show, so the panel stays shut.
  layoutCustomisations: { showPanel: () => false },
  theme: create({
    base: 'light',
    brandTitle: `<span style="display:inline-flex;align-items:center;gap:8px;font-weight:700;font-size:18px;letter-spacing:-0.02em;color:${quiet.foreground}"><img src="./logo/intervals.svg" width="28" height="28" alt="" />TrainWise</span>`,
    brandUrl: '/',
    brandTarget: '_self',
    colorPrimary: quiet.accent,
    colorSecondary: quiet.accent,
    appBg: quiet.surface,
    appContentBg: quiet.background,
    appPreviewBg: quiet.background,
    appBorderColor: quiet.border,
    appBorderRadius: 10,
    fontBase: 'Inter, system-ui, sans-serif',
    textColor: quiet.foreground,
    textMutedColor: quiet.muted,
    textInverseColor: quiet.background,
    barBg: quiet.background,
    barTextColor: quiet.muted,
    barSelectedColor: quiet.accent,
    barHoverColor: quiet.accent,
    inputBg: quiet.background,
    inputBorder: quiet.border,
    inputTextColor: quiet.foreground,
  }),
})
