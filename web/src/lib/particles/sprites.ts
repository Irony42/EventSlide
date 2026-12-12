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

/** The most white mixed into a disc's core, in per cent; and where its colour is full, in per cent of the radius. */
export const DISC_CORE_WHITE = 12
export const DISC_SOLID_AT = 28

/**
 * A soft round light, the default spark: a solid core of its own colour, barely warmed to white at the
 * very middle, feathering out. The core was once pure white to 22 % of the radius: on a pale ground
 * (the Noces blush) that white vanished and every spark read as a small hollow gold ring (art review of
 * 12/12). No stop is lighter than `DISC_CORE_WHITE` per cent white now, and the colour is full by
 * `DISC_SOLID_AT` per cent of the radius.
 */
export const disc = (size: number, colour: string): HTMLElement => {
  const node = base(size, size)
  node.style.borderRadius = '50%'
  node.style.background = `radial-gradient(circle, color-mix(in oklch, ${colour} ${100 - DISC_CORE_WHITE}%, var(--fx-white)) 0 12%, ${colour} ${DISC_SOLID_AT}%, color-mix(in oklch, ${colour} 55%, transparent) 54%, transparent 70%)`
  return node
}

/** A halo without a white heart: bulb glows, bokeh. */
export const glow = (size: number, colour: string): HTMLElement => {
  const node = base(size, size)
  node.style.borderRadius = '50%'
  node.style.background = `radial-gradient(circle, ${colour} 0%, color-mix(in oklch, ${colour} 45%, transparent) 28%, transparent 68%)`
  return node
}

/**
 * Bokeh: a disc whose light swells gently towards its edge, then feathers out. The rim was once a
 * bright band (55 % to 85 % in four hundredths of the radius) that read as a thin circle outline on the
 * join tile and the pale grounds (art review 12/12): no step of the gradient climbs more than
 * `BOKEH_RIM_STEP` points now.
 */
export const bokeh = (size: number, colour: string): HTMLElement => {
  const node = base(size, size)
  node.style.borderRadius = '50%'
  node.style.background = `radial-gradient(circle, color-mix(in oklch, ${colour} 50%, transparent) 0 36%, color-mix(in oklch, ${colour} 58%, transparent) 56%, color-mix(in oklch, ${colour} 40%, transparent) 64%, color-mix(in oklch, ${colour} 14%, transparent) 70%, transparent 74%)`
  return node
}

/** The most a bokeh's light may climb from one stop of its gradient to the next, in mix points. */
export const BOKEH_RIM_STEP = 10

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

/* ------------------------------------------------------------------ shared sprites of the « wahou » ambiances
   Each is one small element, styled through the CSSOM like the rest: a builder takes the shape and
   passes its own `--fx-<key>-*` colour. Anchored at their centre, except `beam` (apex) and `streak`. */

/** A petal: a leaf-shaped blade, one corner sharp. Rotate it as it falls. */
export const petal = (size: number, colour: string): HTMLElement => {
  const node = base(size * 0.7, size)
  node.style.borderRadius = '100% 0 100% 0'
  node.style.background = `linear-gradient(135deg, var(--fx-white) 0%, ${colour} 55%, color-mix(in oklch, ${colour} 70%, transparent))`
  return node
}

/** A heart. */
export const heart = (size: number, colour: string): HTMLElement => {
  const node = base(size, size * 0.92)
  node.style.clipPath =
    'polygon(50% 100%, 12% 62%, 2% 40%, 4% 20%, 18% 6%, 34% 4%, 50% 20%, 66% 4%, 82% 6%, 96% 20%, 98% 40%, 88% 62%)'
  node.style.background = `radial-gradient(circle at 32% 28%, var(--fx-white) 0 10%, ${colour} 42%, color-mix(in oklch, ${colour} 70%, black))`
  return node
}

/** A bat with its wings spread, seen from the front. Wider than high. */
export const bat = (size: number, colour: string): HTMLElement => {
  const node = base(size, size * 0.46)
  node.style.clipPath =
    'polygon(50% 30%, 56% 8%, 60% 28%, 76% 6%, 100% 14%, 90% 34%, 96% 62%, 78% 50%, 66% 100%, 56% 58%, 50% 70%, 44% 58%, 34% 100%, 22% 50%, 4% 62%, 10% 34%, 0 14%, 24% 6%, 40% 28%, 44% 8%)'
  node.style.background = colour
  return node
}

/** An ember: a hot core in an orange halo, smaller and sharper than `glow`. */
export const ember = (size: number, colour: string): HTMLElement => {
  const node = base(size, size)
  node.style.borderRadius = '50%'
  node.style.background = `radial-gradient(circle, var(--fx-white) 0 16%, ${colour} 34%, color-mix(in oklch, ${colour} 35%, transparent) 58%, transparent 70%)`
  return node
}

/** A seed or a grain: a thin ellipse (a dandelion seed turns as it drifts). */
export const seed = (size: number, colour: string): HTMLElement => {
  const node = base(size * 0.36, size)
  node.style.borderRadius = '50%'
  node.style.background = `radial-gradient(ellipse at 50% 30%, var(--fx-white) 0 20%, ${colour} 60%, color-mix(in oklch, ${colour} 40%, transparent))`
  return node
}

/** A leaf or a blade of grass: a pointed lens. */
export const leaf = (size: number, colour: string): HTMLElement => {
  const node = base(size * 0.45, size)
  node.style.borderRadius = '0 100% 0 100%'
  node.style.background = `linear-gradient(160deg, ${colour}, color-mix(in oklch, ${colour} 55%, black))`
  return node
}

/**
 * A beam of light (a spotlight, a sun ray): a triangle whose apex is the node's anchor (top centre)
 * and whose base is `height` below it, `width` wide. Rotate it about the anchor to sweep.
 */
export const beam = (width: number, height: number, colour: string): HTMLElement => {
  const node = base(width, height)
  node.style.margin = `0 0 0 ${px(-width / 2)}`
  node.style.transformOrigin = '50% 0'
  node.style.clipPath = 'polygon(46% 0, 54% 0, 100% 100%, 0 100%)'
  node.style.background = `linear-gradient(180deg, color-mix(in oklch, ${colour} 80%, transparent), color-mix(in oklch, ${colour} 12%, transparent) 70%, transparent)`
  return node
}

/** A glint on water: a thin lens, wide and flat, bright at the middle. */
export const waveGlint = (width: number, colour: string): HTMLElement => {
  const node = base(width, Math.max(2, width * 0.1))
  node.style.borderRadius = '50%'
  node.style.background = `radial-gradient(ellipse, var(--fx-white) 0 12%, ${colour} 45%, transparent 72%)`
  return node
}

/** A card of a garland (a pinched print on its string): a small rounded rectangle with a pale rim. */
export const card = (width: number, colour: string): HTMLElement => {
  const node = base(width, width * 1.3)
  node.style.borderRadius = `${px(width * 0.12)}`
  node.style.border = '1px solid color-mix(in oklch, var(--fx-white) 55%, transparent)'
  node.style.boxSizing = 'border-box'
  node.style.background = `linear-gradient(160deg, color-mix(in oklch, ${colour} 70%, var(--fx-white)), ${colour})`
  return node
}

/** A pennant (a bunting flag): a triangle hanging point down. */
export const pennant = (width: number, colour: string): HTMLElement => {
  const node = base(width, width * 1.15)
  node.style.clipPath = 'polygon(0 0, 100% 0, 50% 100%)'
  node.style.background = colour
  return node
}
