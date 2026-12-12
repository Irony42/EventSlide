/**
 * Guinguette, « Tournée générale » (17 s, launched from the remote). Pennants drop onto a string above
 * the wall and swing; the words pop in; three volleys of paper and sparks go off, one every 3.6 s.
 * Faithful to the « Moments » tab of `ambiances-jardin-wahou-2026-12-11`.
 */
import { sparkBurst, confetti } from '../../../lib/particles/effects'
import { pennant } from '../../../lib/particles/sprites'
import {
  between,
  createTimeline,
  groundOf,
  key,
  letters,
  pickOf,
  runOf,
  subIn,
  wordsOut,
} from './kit'
import type { MomentScript } from './kit'

export const TOURNEE_CAP = 110
/** The pennants on the string: 21, as in the mock-up. */
export const PENNANTS = 21
const COLOURS = [
  'var(--fx-guinguette-gingham)',
  'var(--fx-guinguette-cloth)',
  'var(--fx-guinguette-mustard)',
  'var(--fx-guinguette-kraft)',
  'var(--fx-guinguette-bulb-hot)',
] as const
const SPARKS = [
  'var(--fx-guinguette-bulb)',
  'var(--fx-guinguette-bulb-hot)',
  'var(--fx-guinguette-spark)',
] as const

/** The string the pennants hang from: a thin wire along the same sag, through the top of every flag. */
const stringOf = (width: number, height: number, unit: number): SVGSVGElement => {
  const ns = 'http://www.w3.org/2000/svg'
  const svg = document.createElementNS(ns, 'svg')
  svg.setAttribute('viewBox', `0 0 ${width.toFixed(0)} ${height.toFixed(0)}`)
  svg.setAttribute('aria-hidden', 'true')
  svg.style.position = 'absolute'
  svg.style.inset = '0'
  svg.style.width = '100%'
  svg.style.height = '100%'
  svg.style.pointerEvents = 'none'
  svg.style.overflow = 'visible'
  svg.style.opacity = '0'
  const top = 12.6 * unit
  const points = Array.from({ length: 24 }, (_, i) => {
    const t = i / 23
    return `${(width * t).toFixed(1)} ${((16 + 4 * 36 * t * (1 - t)) * unit - top).toFixed(1)}`
  })
  const path = document.createElementNS(ns, 'path')
  path.setAttribute('d', `M${points.join(' L')}`)
  path.setAttribute('fill', 'none')
  path.setAttribute('stroke-width', (1.6 * unit).toFixed(1))
  path.setAttribute('stroke-linecap', 'round')
  path.style.stroke =
    'color-mix(in oklch, var(--fx-guinguette-kraft) 70%, var(--fx-guinguette-cloth))'
  svg.appendChild(path)
  return svg
}

export const playTournee: MomentScript = (stage, offsetMs) => {
  const timeline = createTimeline(stage, offsetMs)
  const ground = groundOf(stage, TOURNEE_CAP, timeline)
  const { pool, width, height, unit, rnd } = ground
  const wire = stringOf(width, height, unit)
  stage.extra.appendChild(wire)
  wire.animate?.(
    [
      { opacity: 0 },
      { opacity: 0.75, offset: 0.05 },
      { opacity: 0.75, offset: 0.93 },
      { opacity: 0 },
    ],
    { duration: 12_500, fill: 'forwards' },
  )

  timeline.at(0, () => {
    for (let i = 0; i < PENNANTS; i += 1) {
      const t = (i + 1.5) / 23
      const x = width * t
      const y = (16 + 4 * 36 * t * (1 - t)) * unit
      const swing = (k: number): number => (k % 2 === 1 ? 1 : -1) * (13 - k) * 1.1
      const swings = Array.from({ length: 10 }, (_, k) =>
        key(x, y, 1, swing(k + 1), 1, 0.05 + (k + 1) * 0.08),
      )
      pool.add(
        pennant(22 * unit, pickOf(rnd, COLOURS)),
        [key(x, y - 180 * unit, 1, 0, 0), key(x, y, 1, 0, 1, 0.05), ...swings, key(x, y, 1, 0, 0)],
        { duration: 12_500, delay: i * 55, easing: 'ease-in-out' },
      )
    }
  })
  timeline.at(900, () => letters(stage.big, stage.words.title))
  timeline.at(2100, () => subIn(stage.sub, stage.words.sub))
  for (const [index, ms] of [1600, 5200, 8800].entries()) {
    timeline.at(ms, () => {
      const paper = stage.level === 'full' ? 22 : 12
      confetti(pool, ground, paper, undefined, 900)
      for (const x of [0.02, 0.98]) {
        sparkBurst(pool, ground, width * x, height * 0.96, 12, {
          colours: SPARKS,
          speed: [300, 520],
          life: [1800, 2800],
          gravity: 220,
        })
      }
      sparkBurst(pool, ground, width / 2, height * between(rnd, 0.3, 0.4), 14, {
        colours: SPARKS,
        speed: [120, 300],
        gravity: 120,
      })
      if (index > 0)
        sparkBurst(pool, ground, width * between(rnd, 0.2, 0.8), height * 0.2, 10, {
          colours: SPARKS,
        })
    })
  }
  timeline.at(12_400, () => wordsOut(stage, 900))
  const run = runOf(timeline, ground, stage)
  return {
    ...run,
    stop: () => {
      run.stop()
      wire.remove()
    },
  }
}
