/**
 * The kraft paper of the Souvenir style: fibres of `base` darkened by up to `spread - 1` steps. The PDF tiles that
 * texture; the preview, which draws a flat tone, is given its mean, so the two papers are the same colour.
 */
export const KRAFT_FIBRE = { base: [205, 180, 140], spread: 28 } as const

/** The mean of the fibres, as `#rrggbb`. */
export const kraftTone = (): string => {
  const mean = (KRAFT_FIBRE.spread - 1) / 2
  return `#${KRAFT_FIBRE.base
    .map((c) =>
      Math.round(c - mean)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`
}
