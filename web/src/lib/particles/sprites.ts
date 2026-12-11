/**
 * One particle as a DOM node (see `particles.ts` for the module as a whole).
 *
 * Every node is positioned at the top-left corner of its layer with its own centre on that corner
 * (negative margins), so an effect moves it with `translate3d(x, y, 0)` alone. Styles go through the
 * CSSOM (`node.style.x = ...`), which the production CSP does not govern, and colours are the
 * `--fx-*` tokens of `tokens.css`: no raw colour exists in this folder.
 */

/** Palettes, as token references an effect picks from. */
export const GOLD_SPARKS = [
  'var(--fx-gold)',
  'var(--fx-ivory)',
  'var(--fx-amber)',
  'var(--fx-gold)',
] as const
export const NEW_YEAR_SPARKS = [
  'var(--fx-gold)',
  'var(--fx-ivory)',
  'var(--fx-amber)',
  'var(--fx-rose)',
  'var(--fx-sky)',
] as const
export const CONFETTI_COLOURS = [
  'var(--fx-gold)',
  'var(--fx-gold-deep)',
  'var(--fx-ivory)',
  'var(--fx-white)',
] as const
export const BULB_COLOURS = [
  'var(--fx-gold)',
  'var(--fx-ivory)',
  'var(--fx-amber)',
  'var(--fx-ember)',
] as const

const px = (value: number): string => `${value.toFixed(1)}px`

const base = (width: number, height: number): HTMLElement => {
  const node = document.createElement('i')
  const style = node.style
  style.position = 'absolute'
  style.left = '0'
  style.top = '0'
  style.display = 'block'
  style.pointerEvents = 'none'
  style.width = px(width)
  style.height = px(height)
  style.margin = `${px(-height / 2)} 0 0 ${px(-width / 2)}`
  style.opacity = '0'
  return node
}

/** A soft round light: white heart, coloured halo. The default spark. */
export const disc = (size: number, colour: string): HTMLElement => {
  const node = base(size, size)
  node.style.borderRadius = '50%'
  node.style.background = `radial-gradient(circle, var(--fx-white) 0 22%, ${colour} 40%, color-mix(in oklch, ${colour} 40%, transparent) 62%, transparent 72%)`
  return node
}

/** A halo without a white heart: bulb glows, bokeh. */
export const glow = (size: number, colour: string): HTMLElement => {
  const node = base(size, size)
  node.style.borderRadius = '50%'
  node.style.background = `radial-gradient(circle, ${colour} 0%, color-mix(in oklch, ${colour} 45%, transparent) 28%, transparent 68%)`
  return node
}

/** Bokeh: a disc with a brighter rim. */
export const bokeh = (size: number, colour: string): HTMLElement => {
  const node = base(size, size)
  node.style.borderRadius = '50%'
  node.style.background = `radial-gradient(circle, color-mix(in oklch, ${colour} 55%, transparent) 0 58%, color-mix(in oklch, ${colour} 85%, transparent) 62%, color-mix(in oklch, ${colour} 18%, transparent) 70%, transparent 72%)`
  return node
}

/** A four-pointed star, for twinkles and glints. */
export const star4 = (size: number, colour: string): HTMLElement => {
  const node = base(size, size)
  node.style.clipPath =
    'polygon(50% 0, 58% 42%, 100% 50%, 58% 58%, 50% 100%, 42% 58%, 0 50%, 42% 42%)'
  node.style.background = `radial-gradient(circle, var(--fx-white) 0 18%, ${colour} 45%, transparent 70%)`
  return node
}

/** A comet: a thin bar whose bright head is its right end (the node's anchor). */
export const streak = (length: number, thickness: number, colour: string): HTMLElement => {
  const node = base(length, thickness)
  node.style.margin = `${px(-thickness / 2)} 0 0 ${px(-length)}`
  node.style.borderRadius = '2px'
  node.style.transformOrigin = '100% 50%'
  node.style.background = `linear-gradient(90deg, transparent, ${colour} 70%, var(--fx-white))`
  return node
}

/** A soap-bubble of champagne: a gold rim, a bright highlight. */
export const bubble = (size: number): HTMLElement => {
  const node = base(size, size)
  node.style.borderRadius = '50%'
  node.style.border = '1px solid color-mix(in oklch, var(--fx-gold-deep) 60%, transparent)'
  node.style.boxSizing = 'border-box'
  node.style.background =
    'radial-gradient(circle at 32% 30%, var(--fx-white) 0 14%, color-mix(in oklch, var(--fx-ivory) 40%, transparent) 42%, color-mix(in oklch, var(--fx-gold) 16%, transparent) 72%)'
  return node
}

/** A snowflake seen from afar: a white dot with a pale blue edge, readable on a white ground. */
export const flake = (size: number): HTMLElement => {
  const node = base(size, size)
  node.style.borderRadius = '50%'
  node.style.background =
    'radial-gradient(circle, var(--fx-white) 0 58%, color-mix(in oklch, var(--fx-frost) 60%, transparent) 64% 80%, transparent 84%)'
  return node
}

/** A strip of foil. */
export const confettiPiece = (width: number, colour: string): HTMLElement => {
  const node = base(width, width * 1.7)
  node.style.borderRadius = '2px'
  node.style.background = colour
  return node
}

/** A light bulb of the string: a small ellipse with its own halo. */
export const bulb = (size: number, colour: string): HTMLElement => {
  const node = base(size * 0.7, size)
  node.style.borderRadius = '50% 50% 50% 50% / 58% 58% 42% 42%'
  node.style.background = colour
  node.style.boxShadow = `0 0 ${px(size * 1.1)} ${px(size * 0.45)} color-mix(in oklch, ${colour} 60%, transparent)`
  return node
}

/** A ring that grows and fades. */
export const ring = (size: number, colour: string): HTMLElement => {
  const node = base(size, size)
  node.style.borderRadius = '50%'
  node.style.border = `3px solid ${colour}`
  node.style.boxSizing = 'border-box'
  return node
}

/** A full-layer wash of light (the flash of a salvo). */
export const wash = (colour: string): HTMLElement => {
  const node = document.createElement('i')
  const style = node.style
  style.position = 'absolute'
  style.inset = '0'
  style.pointerEvents = 'none'
  style.opacity = '0'
  style.background = `radial-gradient(ellipse at 50% 42%, color-mix(in oklch, ${colour} 55%, transparent), color-mix(in oklch, ${colour} 12%, transparent) 45%, transparent 70%)`
  return node
}

/** A diagonal band of light that crosses the layer (a sheen). */
export const sheen = (width: number, height: number, colour: string): HTMLElement => {
  const node = base(width, height)
  node.style.margin = `${px(-height / 2)} 0 0 ${px(-width)}`
  node.style.background = `linear-gradient(100deg, transparent, color-mix(in oklch, ${colour} 70%, transparent), transparent)`
  return node
}
