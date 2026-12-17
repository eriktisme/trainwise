import { useCSSVariable } from 'uniwind'

const NAMES = [
  '--color-background',
  '--color-border',
  '--color-muted',
  '--color-fitness',
  '--color-fatigue',
  '--color-run',
  '--color-ride',
  '--color-strength',
  '--color-surface',
  '--color-foreground',
  '--color-band',
  '--color-positive',
  '--color-positive-soft',
] as const

export interface ChartColors {
  readonly background: string
  readonly border: string
  readonly muted: string
  readonly fitness: string
  readonly fatigue: string
  readonly run: string
  readonly ride: string
  readonly strength: string
  readonly surface: string
  readonly foreground: string
  readonly band: string
  readonly positive: string
  readonly positiveSoft: string
}

/**
 * The theme's tokens for drawing with react-native-svg, which takes colours
 * rather than class names. They follow the theme, as every class does.
 */
export const useChartColors = (): ChartColors => {
  const values = useCSSVariable([...NAMES])
  const at = (index: number) => String(values[index] ?? 'transparent')
  return {
    background: at(0),
    border: at(1),
    muted: at(2),
    fitness: at(3),
    fatigue: at(4),
    run: at(5),
    ride: at(6),
    strength: at(7),
    surface: at(8),
    foreground: at(9),
    band: at(10),
    positive: at(11),
    positiveSoft: at(12),
  }
}
