/**
 * What is switched off first when a machine cannot afford the interface — roadmap 11.3.
 *
 * The wall measures itself while it runs, because the only honest frame-rate number is one taken
 * on the machine that has to hold it: **it is not coping — what goes?**
 *
 * ## Why this is a list and not a judgement
 *
 * The roadmap asks for "a written rule for what is switched off first when a device cannot
 * afford it". A rule written down and nowhere else is the shape of defect a mutation audit
 * has already found in this repository more than once, so the order lives here as data,
 * every consequence is derived from it, and `budget.test.ts` is what fails when somebody
 * reorders it.
 *
 * ## The order, and the reason for each step
 *
 * 1. **`decor`.** The ambiance's animated decor (the particles, the garlands, the halos and the
 *    ground painted under them, `lib/particles`). It is the one thing on the wall that is not the
 *    photographs, so it goes first (Pierre, 12/12: « on enlève le décor si la machine peine trop »):
 *    on the CI runner, which has no GPU, the default ambiance's decor halved the wall's frame rate
 *    (49 to 24 frames a second). It is judged against a higher floor than the two below
 *    (`DECOR_MIN_FRAMES_PER_SECOND`), so that its own cost never pushes the photographs to the
 *    edge, and a wall that wears no decor skips the rung instead of spending two windows on it.
 *    What remains is no animated decor: the ambiance's printed garland and ground, the ones a frozen
 *    wall shows. The margin over a 30 Hz projector is thin on purpose (a window there still holds
 *    with a 200 ms stall in it, not with two in a row past 250 ms): such a wall is one the decor
 *    is costing, and the shed is one-way.
 * 2. **`ken-burns`.** The wall's slow zoom runs on every frame of every slide. Giving it up
 *    is the largest saving left, and what remains is a photograph held still — which is
 *    what a guest who asked for reduced motion already sees.
 * 3. **`crossfade`.** A second of compositing in every eight. Last, because it is the
 *    cheapest and because a cut is the most noticeable of the three losses.
 *
 * ## What is *not* on the ladder, and will not be
 *
 * The guest's critical path, and every surface that is not the wall. Join, pick, send. Roadmap
 * 11.3's third non-goal is explicit that nothing there may get slower or longer. The ladder
 * used to open with the glass blur, which was the one rung a phone could give up; with the
 * material retired (ADR 0012) a phone has nothing left to shed, so only the wall measures.
 *
 * ## Every rung is a rendering this product already ships
 *
 * That is the argument for doing this automatically at all. Shedding `decor` lands on the ambiance without its animated decor, which a frozen
 * wall already shows. Shedding `ken-burns` and `crossfade` lands on exactly what `prefers-reduced-motion`
 * renders, which has committed visual baselines of its own. So a degraded wall is not an
 * unreviewed look — it is a reviewed one, arrived at for a second reason.
 */

/**
 * The order, and the whole of the rule. Everything below is derived from it. Exported as a
 * deliberate test seam: the ladder tests walk the real list and pin its order.
 */
export const SHED_ORDER = ['decor', 'ken-burns', 'crossfade'] as const

export type Cost = (typeof SHED_ORDER)[number]

/**
 * How many of `SHED_ORDER` have been given up.
 *
 * A count rather than a name, because the thing that matters about a rung is which side of
 * it a cost falls on, and a count is the only spelling of that which cannot disagree with
 * the order above.
 */
export type BudgetLevel = 0 | 1 | 2 | 3

/** Whether a surface at this level still pays for a given cost. */
export const affords = (level: BudgetLevel, cost: Cost): boolean =>
  SHED_ORDER.indexOf(cost) >= level

/** One more rung down, and never past the last one: what is left is the photograph. */
const shedOne = (level: BudgetLevel): BudgetLevel =>
  level >= SHED_ORDER.length ? level : ((level + 1) as BudgetLevel)

/** What the wall has given up, for the stylesheets that have to know. */
export type WallBudget = 'still' | 'cut'

export interface WallBudgetProps {
  readonly 'data-wall-budget'?: WallBudget
}

/**
 * The marker the wall spreads on its own root.
 *
 * Absent while the wall still has its motion, so that a wall that is coping renders the DOM it rendered before any
 * of this existed, so the committed baselines in `tests/e2e/visual/` stay committed and the
 * default is the undegraded one.
 */
export const wallBudgetProps = (level: BudgetLevel): WallBudgetProps => {
  if (affords(level, 'ken-burns')) return {}
  return { 'data-wall-budget': affords(level, 'crossfade') ? 'still' : 'cut' }
}

/**
 * How many consecutive bad verdicts it takes to give something up.
 *
 * One is a garbage collection, a video keyframe, or the next slide's photograph being
 * decoded. The wall does all three all evening and the room never sees them. Stopping Ken
 * Burns in front of a hundred people because of one of them would be a worse bug than the
 * one this exists to prevent.
 */
const STRIKES_BEFORE_SHEDDING = 2

export interface BudgetState {
  readonly level: BudgetLevel
  readonly strikes: number
}

/**
 * One verdict, folded in.
 *
 * **One-way.** A good verdict clears the strikes and never gives a rung back. That is a
 * decision and not an omission: what made the frames come back may well be the effect being
 * off, so restoring it invites a wall that oscillates — zoom on, zoom off, zoom on — in
 * front of a room. An evening is a few hours and a reload costs a keystroke.
 */
export const afterVerdict = (
  { level, strikes }: BudgetState,
  held: boolean,
  decor: boolean,
): BudgetState => {
  if (held) return { level, strikes: 0 }
  if (level >= SHED_ORDER.length) return { level, strikes: 0 }
  const next = strikes + 1
  if (next < STRIKES_BEFORE_SHEDDING) return { level, strikes: next }
  // A wall that wears no decor has nothing to give up on the first rung: it goes straight to the
  // zoom, as fast as it did before the decor existed.
  const shed = shedOne(level)
  return { level: affords(level, 'decor') && !decor ? shedOne(shed) : shed, strikes: 0 }
}

/**
 * How many frames make a window, and why it is this many.
 *
 * About a second and a half at 60 Hz — long enough that one decode cannot dominate it, short
 * enough that two of them fit inside a single slide, so a wall that genuinely cannot cope
 * has given up its zoom before the second photograph rather than after the tenth.
 */
export const FRAME_WINDOW = 90

/**
 * The frame rate below which the room stops seeing motion and starts seeing steps.
 *
 * **This number is measured, and two rules were thrown away getting to it.** The first said
 * "no more than a fifth of a window may come in late", where late meant an interval half
 * again longer than the cadence — a dropped frame. The second said "the wall must deliver
 * more than half the frames its display offered". Both looked reasonable and both were
 * pointed at real walls by `tests/e2e/perf/frame-budget.spec.ts`, which is what settled
 * it:
 *
 * | The wall under measurement                       | frames/s | dropped | delivered |
 * | ------------------------------------------------ | -------- | ------- | --------- |
 * | As shipped, idle                                 | 56.0     | 8.4%    | 0.92      |
 * | As shipped, six browsers beside it               | 45.2     | 16.3%   | 0.75      |
 * | As shipped, eight                                | 35.7     | 32.1%   | 0.59      |
 * | Every other frame held back                      | 37.0     | 50%     | 0.61      |
 * | Every frame held back 80 ms                      | 12.2     | —       | 1.00      |
 *
 * Read the last three rows together and both discarded rules fall over. A healthy wall on a
 * busy machine drops a third of its frames, so a threshold on dropped frames is a threshold
 * a working room reaches on a busy night. A wall deliberately held to every other frame
 * delivers 0.61 while a healthy contended one delivers 0.59, so the delivered share cannot
 * tell them apart at all — and a machine slowed uniformly delivers 1.00, because when every
 * frame is late none of them is late *relative to the others*.
 *
 * What separates every row cleanly is the plainest number available: **how many frames a
 * second the room actually got.** Healthy walls measured 35.7 to 56.0 and a wall in trouble
 * measured 12.2 to 37.0, so the floor goes at 24 — cinema's, and below every display a
 * venue can plug in, which is what stops a 30 Hz projector over a long HDMI cable being
 * mistaken for a machine that cannot cope.
 */
export const MIN_FRAMES_PER_SECOND = 24

/**
 * The frame rate a wall must hold to keep its decor: the floor plus a sixth.
 *
 * The decor is the one cost on the wall that is not the photographs, so it is not allowed to bring
 * them to the edge of the floor before it goes: a wall that holds 26 frames a second with its
 * garland and its sparkles is a wall one decode away from losing its zoom for the evening. 28 keeps
 * the decor on every display a venue plugs in (a 30 Hz projector holds 30) and on the busy healthy
 * walls `frame-budget.spec.ts` measured (35.7 and up), and takes it away from the CI runner
 * without a GPU, which held 22 to 25 with it and 46 to 60 without.
 */
export const DECOR_MIN_FRAMES_PER_SECOND = 28

/** The floor a window is judged against on this rung: the decor's while it is still worn, the room's after. */
export const floorAt = (level: BudgetLevel, decor: boolean): number =>
  decor && affords(level, 'decor') ? DECOR_MIN_FRAMES_PER_SECOND : MIN_FRAMES_PER_SECOND

/**
 * The most a single interval may contribute to a window.
 *
 * `requestAnimationFrame` stops firing on a hidden tab, and a laptop lid closed between two
 * courses of a wedding dinner produces one interval of several minutes. That is not a frame
 * anybody waited for, and letting it into the average would degrade a wall that had simply
 * been asleep.
 */
const STOPPED_PAINTING_MS = 1_000

/**
 * One interval, as it counts — clamped, not discarded.
 *
 * **Discarding was here first and it had the rule backwards.** A gap over the ceiling threw
 * the whole window away, which meant a machine bad enough to stall for more than a second —
 * which is to say the exact machine this feature exists for — never assembled a window at
 * all and therefore never gave anything up. The wall that needed the budget most was the one
 * guaranteed not to get it.
 *
 * Clamping keeps the window and bounds the damage in both directions. A lid closed for ten
 * minutes contributes one second, which a window of ninety frames absorbs without a verdict;
 * a machine that stalls for a second and a half every few seconds contributes a second every
 * time, which drags the average under the floor exactly as it should.
 */
export const frameIntervalOf = (ms: number): number | null =>
  ms > 0 ? Math.min(ms, STOPPED_PAINTING_MS) : null

/**
 * How many frames a second this stretch of intervals actually put on the screen. Exported as a
 * deliberate test seam: `windowHolds` only says yes or no, and the figures are what the tests pin.
 */
export const frameRateOf = (intervals: readonly number[]): number => {
  const elapsed = intervals.reduce((total, ms) => total + ms, 0)
  if (elapsed === 0) return Number.POSITIVE_INFINITY
  return (1_000 * intervals.length) / elapsed
}

/**
 * Whether a window of frame intervals held.
 *
 * An average over ninety frames rather than a count of bad ones, which is what makes it
 * survive a burst: a single 900 ms stall in an otherwise perfect window still leaves the
 * average at 26 ms, and the wall does stall like that — a photograph decoding, a clip's
 * keyframe, a collection.
 *
 * A window shorter than `FRAME_WINDOW` holds by definition — evidence rather than a guess.
 * Degrading on the three intervals React's first paint produces is the failure mode a short
 * window would have, and it would fire on every machine there is.
 */
export const windowHolds = (
  intervals: readonly number[],
  floor: number = MIN_FRAMES_PER_SECOND,
): boolean => intervals.length < FRAME_WINDOW || frameRateOf(intervals) >= floor
