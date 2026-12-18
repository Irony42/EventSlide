/**
 * The colours a chart may use, as token names. A single series takes `accent`; two series take
 * `chart-1` and `chart-2` (spec 44; docs/DESIGN-SYSTEM.md §2). The names are spelled out so that
 * `tokensUsed.guard.test.ts` sees every token used.
 */
export type ChartColor = 'accent' | 'chart-1' | 'chart-2'

export const colorOf = (color: ChartColor): string => {
  switch (color) {
    case 'chart-1':
      return 'var(--chart-1)'
    case 'chart-2':
      return 'var(--chart-2)'
    case 'accent':
      return 'var(--accent)'
  }
}

/** The ramp of the heatmap, step 0 (empty) to 5 (the most). */
export const HEAT_COLORS = [
  'var(--chart-seq-0)',
  'var(--chart-seq-1)',
  'var(--chart-seq-2)',
  'var(--chart-seq-3)',
  'var(--chart-seq-4)',
  'var(--chart-seq-5)',
] as const
