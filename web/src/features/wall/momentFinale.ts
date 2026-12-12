import {
  between,
  createPool,
  createScheduler,
  jitterMs,
  pickOf,
  scaledCap,
  type FxAmbiance,
  type FxLevel,
} from '../../lib/particles/particles'
import {
  confetti,
  bubbleRush,
  edgeFlash,
  firework,
  gust,
  lightChase,
  sheenSweep,
  sparkBurst,
  stageOf,
} from '../../lib/particles/effects'
import { CONFETTI_COLOURS, GOLD_SPARKS, NEW_YEAR_SPARKS } from '../../lib/particles/sprites'

/**
 * Live nodes the finale may hold at once, on the wall at level `full` (`half` takes half). Lower than
 * the mock-ups' peaks (110 and 130): the moment draws over a wall that is still running.
 */
export const FINALE_CAPS = { minuit: 110, champagne: 100, veillee: 120, flocons: 100 } as const

const SNOW_SPARKS = ['var(--fx-white)', 'var(--fx-sky)', 'var(--fx-gold)'] as const

export interface Finale {
  readonly pause: () => void
  readonly resume: () => void
  readonly stop: () => void
  /** The most nodes the finale held at once. */
  readonly peak: () => number
  readonly cap: number
}

/**
 * The celebration behind the greeting: fireworks (minuit), bubbles and gold confetti (champagne), a light
 * chase and fountains of gold (veillee, at the slowed pace of the mock-up), a blizzard (flocons).
 * Draws nothing unless the level animates. `rnd` is injected for the tests.
 */
export const playFinale = (
  ambiance: FxAmbiance,
  layer: HTMLElement,
  level: FxLevel,
  rnd: () => number = Math.random,
): Finale => {
  // Only the four festive ambiances have a moment (`momentKindOf`); any other key gets an inert finale.
  const ceiling = ambiance in FINALE_CAPS ? FINALE_CAPS[ambiance as keyof typeof FINALE_CAPS] : 0
  const cap = level === 'full' || level === 'half' ? scaledCap(ceiling, level) : 0
  const pool = createPool(layer, cap)
  const scheduler = createScheduler()
  const finale: Finale = {
    cap,
    peak: () => pool.peak,
    pause: () => {
      scheduler.pause()
      pool.pause()
    },
    resume: () => {
      scheduler.resume()
      pool.resume()
    },
    stop: () => {
      scheduler.stop()
      pool.clear()
    },
  }
  if (cap === 0) return finale
  const stage = stageOf(layer, rnd)
  const { width, height } = stage
  // The paint-heavy sprites (washes, sheen bands, light halos) are for level `full`; `half` keeps the sparks.
  const glows = level === 'full'
  const spot = (): { x: number; y: number } => ({
    x: between(rnd, 0.12, 0.88) * width,
    y: between(rnd, 0.12, 0.5) * height,
  })

  if (ambiance === 'minuit') {
    if (glows) edgeFlash(pool, 'var(--fx-gold)')
    for (let i = 0; i < 3; i += 1) {
      const { x, y } = spot()
      firework(pool, stage, { x, y, colours: NEW_YEAR_SPARKS, delayMs: i * 450 })
    }
    scheduler.every(
      () => jitterMs(1000, 1500, rnd),
      () => {
        const { x, y } = spot()
        firework(pool, stage, { x, y, colours: NEW_YEAR_SPARKS })
      },
    )
  } else if (ambiance === 'champagne') {
    if (glows) sheenSweep(pool, stage, 'var(--fx-ivory)')
    bubbleRush(pool, stage, 40)
    confetti(pool, stage, 28, CONFETTI_COLOURS, 2500)
    scheduler.every(
      () => jitterMs(1000, 1500, rnd),
      () => {
        bubbleRush(pool, stage, 8)
        const { x, y } = spot()
        sparkBurst(pool, stage, x, y, 12, { colours: GOLD_SPARKS })
      },
    )
    scheduler.every(
      () => jitterMs(2500, 3500, rnd),
      () => {
        confetti(pool, stage, 14, CONFETTI_COLOURS, 1500)
      },
    )
  } else if (ambiance === 'veillee') {
    if (glows) lightChase(pool, stage, 1)
    sparkBurst(pool, stage, width / 2, height * 0.3, 36, {
      colours: GOLD_SPARKS,
      speed: [80, 190],
      life: [2800, 4200],
      gravity: 55,
    })
    scheduler.every(
      () => jitterMs(1800, 2200, rnd),
      () => {
        if (glows) lightChase(pool, stage, 1)
      },
    )
    scheduler.every(
      () => jitterMs(900, 1300, rnd),
      () => {
        const x = pickOf(rnd, [0.09, 0.3, 0.5, 0.7, 0.91]) * width
        sparkBurst(pool, stage, x, height * 0.92, 10, {
          colours: GOLD_SPARKS,
          speed: [250, 360],
          life: [2900, 4200],
          gravity: 140,
        })
      },
    )
    scheduler.every(
      () => jitterMs(3000, 3400, rnd),
      () => {
        const { x, y } = spot()
        sparkBurst(pool, stage, x, y, 30, {
          colours: GOLD_SPARKS,
          speed: [80, 190],
          life: [2800, 4200],
          gravity: 55,
        })
      },
    )
  } else {
    gust(pool, stage, 16, glows)
    scheduler.every(
      () => jitterMs(2400, 3000, rnd),
      () => {
        gust(pool, stage, 12, glows && rnd() < 0.5)
      },
    )
    scheduler.every(
      () => jitterMs(1400, 1900, rnd),
      () => {
        const { x, y } = spot()
        sparkBurst(pool, stage, x, y, 24, {
          colours: SNOW_SPARKS,
          speed: [80, 180],
          life: [2800, 4200],
          gravity: 45,
        })
      },
    )
  }
  return finale
}
