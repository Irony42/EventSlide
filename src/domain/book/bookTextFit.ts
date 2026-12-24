/**
 * How a printed text that does not fit gives way: it shrinks by this step down to a floor, and past the floor it is drawn
 * whole, past its box, never cut. The PDF's `drawText` reads these; the host's preview mirrors them
 * (`web/src/features/admin/book/useBookTextFit.ts`, both pinned by their tests).
 */
export const TEXT_FIT_STEP_PT = 0.5
/** The floor of a text that names none. */
export const TEXT_FIT_FLOOR_PT = 6
