/**
 * Where the spotlight puts the host's prompts beside the photograph on screen (08/12).
 *
 * The photograph is always centred on the screen and always at the largest size that fits: the
 * prompts make room for it, never the other way round. Until 08/12 the mission column reserved the
 * start side of the screen and the photograph centred itself in what was left, so a phone's portrait
 * shot sat a quarter of the screen off-centre with the corner QR card on its edge.
 *
 * - `wings`: the letterbox beside the photograph is wide enough for the column, so the whole list
 *   stands in it and covers nothing. A portrait phone photograph on a 16:9 screen, the common case.
 * - `folded`: it is not (a landscape photograph, or a portrait screen), so the list folds into a
 *   small card in the top-start corner that shows one prompt at a time. The photograph keeps its
 *   full size and gives up one corner, the part of a picture the room looks at least.
 */
export type MissionPlace = 'wings' | 'folded'

export interface Size {
  readonly width: number
  readonly height: number
}

/**
 * How far the Ken Burns zoom grows a wide photograph (`ken-burns` in `SlideLayer.module.css`). A tall
 * one never grows past its fit (`ken-burns-tall` ends at `scale(1)`), so it needs no margin.
 */
export const WIDE_KEN_BURNS_SCALE = 1.08

/**
 * @param photo the photograph on screen, in its own pixels; `null` when there is none.
 * @param screen the wall's size, in CSS pixels.
 * @param reserve how far from the start edge the column reaches, its gutter included: the letterbox
 *   must be at least this wide for the list to stand in it.
 *
 * Anything not measured yet (a zero size, no photograph) answers `wings`, the list as it always was:
 * a guess that folds nothing the room could have read.
 */
export function missionPlace(photo: Size | null, screen: Size, reserve: number): MissionPlace {
  if (photo === null || photo.width <= 0 || photo.height <= 0) return 'wings'
  if (screen.width <= 0 || screen.height <= 0) return 'wings'

  const fitted = Math.min(screen.width, (screen.height * photo.width) / photo.height)
  const shown =
    photo.width > photo.height ? Math.min(screen.width, fitted * WIDE_KEN_BURNS_SCALE) : fitted
  const letterbox = (screen.width - shown) / 2

  return letterbox >= reserve ? 'wings' : 'folded'
}
