/** A rectangle in the stage's own coordinates (pixels from its top left corner). */
export interface Box {
  readonly left: number
  readonly top: number
  readonly width: number
  readonly height: number
}

export interface Size {
  readonly width: number
  readonly height: number
}

export interface Point {
  readonly left: number
  readonly top: number
}

/** Space kept between a floating thing and the edges, and between it and what it floats by. */
export const FS_GAP = 10

/** Under this stage width the toolbar is a bar docked at the foot (a phone), not a tool floating by the photograph. */
export const FS_DOCK_BELOW_PX = 640

const clamp = (value: number, min: number, max: number): number =>
  max < min ? min : Math.max(min, Math.min(max, value))

/** Left edge of a floating thing of `width` centred on `centre`, kept inside the stage. */
export const centred = (centre: number, width: number, stage: number): number =>
  clamp(centre - width / 2, FS_GAP, stage - width - FS_GAP)

/**
 * Where the toolbar goes for the photograph `photo`: inside its box near the bottom edge when the box is big enough
 * (wide and tall) to hold it and still show the selection outline, else just below it, else just above it, else pinned to the foot
 * of the stage. Never off the stage, never over the outline of the selection (the outline is the box's edge).
 */
export function placeToolbar(photo: Box, tool: Size, stage: Size): Point {
  const left = centred(photo.left + photo.width / 2, tool.width, stage.width)
  const bottom = photo.top + photo.height
  const roomy =
    photo.height >= tool.height + 2 * FS_GAP + 6 && photo.width >= tool.width + 2 * FS_GAP
  if (roomy) return { left, top: bottom - tool.height - FS_GAP }
  const room = stage.height - FS_GAP - tool.height
  if (bottom + FS_GAP <= room) return { left, top: bottom + FS_GAP }
  const above = photo.top - FS_GAP - tool.height
  if (above >= FS_GAP) return { left, top: above }
  return { left, top: clamp(room, FS_GAP, room) }
}

/** Where a popover goes by the button that opened it: over the toolbar when there is room, else under it. */
export function placePopover(button: Box, toolbar: Box, pop: Size, stage: Size): Point {
  const left = centred(button.left + button.width / 2, pop.width, stage.width)
  const over = toolbar.top - FS_GAP - pop.height
  if (over >= FS_GAP) return { left, top: over }
  const under = toolbar.top + toolbar.height + FS_GAP
  return { left, top: clamp(under, FS_GAP, stage.height - pop.height - FS_GAP) }
}
