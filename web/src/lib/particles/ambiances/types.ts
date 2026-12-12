/**
 * The contract of one ambiance's scenes. A builder writes `ambiances/<key>.ts`, which exports one
 * `AmbianceFx` (see `veillee.ts` for a full one, `guinguette.ts` for a stub to replace), and the
 * registry in `index.ts` is the only other line that names it.
 *
 * What the engine does for you: the level ladder (`createAmbientScene` / `createBurstScene` return
 * an empty scene at `off`; a burst draws nothing unless the level moves), the caps (`pool()` hands
 * out a `Pool` capped at `scaledCap(declared cap, level, share)`: `half` halves, a phone takes a
 * third), the timers (one `Scheduler`, stopped with the scene, skipping ticks while paused) and the
 * cleanup (every pool is cleared and every `adopt`ed node removed at `stop`).
 *
 * What you do: draw with `Pool.add` (moving, only `transform` and `opacity` animate) or
 * `Pool.place` (still decor) according to `ctx.moving`, and never exceed what you declared.
 */
import type { FxLevel, Pool, Scheduler } from '../particles'
import type { FxArea, Stage } from '../effects'

/** What `createAmbient` is given. */
export interface AmbientContext {
  readonly layer: HTMLElement
  readonly stage: Stage
  /** `full`, `half` (budget rung `still`: drop glows, cheaper sprites) or `static` (a still decor). Never `off`. */
  readonly level: FxLevel
  /** `full` or `half`: the decor may animate. At `static`, `place` a still decor instead of `add`. */
  readonly moving: boolean
  readonly rnd: () => number
  /** Use it for every `every` / `after`; it is stopped with the scene and paused with a hidden tab. */
  readonly scheduler: Scheduler
  /** The `Pool` of one declared family (`ambient` caps): throws on an undeclared name. */
  pool(family: string): Pool
  /** An extra node that is not a particle (an SVG wire, a ground strip): removed at `stop`. */
  adopt(node: Element): void
}

/**
 * Where a burst may draw, as the wall gives it (fractions of the layer): the arriving photograph clear of
 * its caption and of the join card (the rectangle itself), and the other places a node may live whole:
 * the free ground around the tiles, the photograph's other clear parts (`also`). The wall computes it
 * (`features/wall/burstArea.ts`); `confine.ts` keeps every node of the burst inside one of them.
 */
export interface BurstArea extends FxArea {
  readonly also?: readonly FxArea[]
}

/** What `fire` is given: the front layer's pool, sized for exactly one burst of the ambiance. */
export interface BurstContext {
  readonly front: Pool
  readonly stage: Stage
  /** `full` or `half`: a burst never plays at `static` or `off`. Test `level === 'full'` for glows. */
  readonly level: FxLevel
  /** Where an arrival may land (fractions); keep a burst off the photo centre if it must. */
  readonly area: BurstArea
  /** A random point of `area`, in stage pixels. */
  spot(): { readonly x: number; readonly y: number }
  /** The middle of `area`, in stage pixels. */
  readonly centre: { readonly x: number; readonly y: number }
}

export interface AmbianceFx {
  /** Live-node ceiling per family on the wall at `full` (the mock-up's « Ce qui bouge » caps). */
  readonly ambient: Readonly<Record<string, number>>
  /**
   * The `--fx-<key>-*` colour tokens of `tokens.css` that belong to this ambiance (the shared lights
   * `--fx-white`, `--fx-gold`... belong to none). `ambiances.test.ts` fails on a token of the
   * prefix that is not listed, and on a listed one that tokens.css does not declare: the palette and
   * the stylesheet cannot drift apart. Builders never edit tokens.css; they use what is listed.
   */
  readonly palette: readonly string[]
  /** The front layer's cap: exactly one burst. */
  readonly burst: number
  /**
   * Opt-in, one line: the ambiance's static ornament garland (the strips of `base.css`) hides while
   * the ambient decor is mounted on the wall, and comes back when fx is `off`. Leave it out when the
   * animated decor draws no garland of its own.
   */
  readonly hidesStaticGarland?: boolean
  /** Draws the ambient decor behind the photographs. Called once per mount, not at level `off`. */
  createAmbient(ctx: AmbientContext): void
  /** Plays the arrival burst; returns how many nodes were drawn (0 when none could be). */
  fire(ctx: BurstContext): number
}
