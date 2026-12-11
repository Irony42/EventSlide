/**
 * Sortilège, Halloween (16.5 s, at midnight on 31/10 on the wall machine's clock). The clock runs the last
 * seconds to midnight under the date, a ring of orange light at 00:00:00, then « Joyeuse Halloween » flickers
 * in while bats cross the wall and embers swirl. Faithful to the « Moments » tab of
 * `ambiances-nuit-wahou-2026-12-11`.
 */
import {
  between,
  createTimeline,
  groundOf,
  key,
  letters,
  pickOf,
  prop,
  runOf,
  subIn,
  wordsOut,
} from './kit'
import { bat, ember, ring } from '../../../lib/particles/sprites'
import type { MomentScript } from './kit'

export const HALLOWEEN_CAP = 100
/** The clock's faces, from the first millisecond of the window to midnight. */
export const HALLOWEEN_CLOCK = [
  { atMs: 0, text: '23:59:56' },
  { atMs: 500, text: '23:59:57' },
  { atMs: 1500, text: '23:59:58' },
  { atMs: 2500, text: '23:59:59' },
  { atMs: 3500, text: '00:00:00' },
] as const
/** The midnight, from the start of the window, and the clock's end. */
export const HALLOWEEN_MIDNIGHT_MS = 3500
const CLOCK_OFF_MS = 4000
const EMBERS = [
  'var(--fx-sortilege-lantern)',
  'var(--fx-sortilege-ember)',
  'var(--fx-sortilege-firefly)',
  'var(--fx-sortilege-lavender)',
  'var(--fx-sortilege-lantern-hot)',
] as const

export const playHalloween: MomentScript = (stage, offsetMs) => {
  const timeline = createTimeline(stage, offsetMs)
  const ground = groundOf(stage, HALLOWEEN_CAP)
  const { pool, width, height, unit, rnd } = ground
  let digits: HTMLElement | null = null
  let box: HTMLElement | null = null

  timeline.at(0, () => {
    box = prop(stage.extra, {
      left: '0',
      right: '0',
      top: '28%',
      textAlign: 'center',
      fontFamily: 'var(--font-carton)',
      color: 'var(--text-primary)',
    })
    const caption = document.createElement('div')
    caption.textContent = stage.words.caption
    Object.assign(caption.style, {
      fontSize: 'var(--text-xl)',
      letterSpacing: '0.3em',
      textTransform: 'uppercase',
      color: 'var(--fx-sortilege-lantern)',
    })
    digits = document.createElement('div')
    Object.assign(digits.style, {
      fontSize: 'calc(var(--wall-announcement-size) * 1.6)',
      fontVariantNumeric: 'tabular-nums',
      lineHeight: '1.1',
      fontWeight: 'var(--font-carton-weight)',
    })
    box.append(caption, digits)
  })
  for (const face of HALLOWEEN_CLOCK) {
    timeline.at(face.atMs, () => {
      if (digits === null) return
      digits.textContent = face.text
      digits.animate?.(
        [
          { transform: 'scale(1.25)', opacity: 0.4 },
          { transform: 'scale(1)', opacity: 1 },
        ],
        { duration: 420, easing: 'ease-out' },
      )
      if (face.atMs === HALLOWEEN_MIDNIGHT_MS && stage.level === 'full') {
        pool.add(
          ring(360 * unit, 'var(--fx-sortilege-ember)'),
          [key(width / 2, height * 0.4, 0.1, 0, 0.9), key(width / 2, height * 0.4, 2.4, 0, 0)],
          { duration: 1600, easing: 'ease-out' },
        )
      }
    })
  }
  timeline.at(CLOCK_OFF_MS, () => {
    box?.remove()
    letters(stage.big, stage.words.title, { step: 85, flicker: true })
  })
  timeline.at(5500, () => subIn(stage.sub, stage.words.sub))
  // Bats: eight crossings, two at a time, one second apart.
  for (let k = 0; k < 8; k += 1) {
    timeline.at(CLOCK_OFF_MS + k * 1000, () => {
      for (let j = 0; j < (stage.level === 'full' ? 2 : 1); j += 1) {
        const dir = (k + j) % 2 === 0 ? 1 : -1
        const y = between(rnd, 0.12, 0.8) * height
        const amp = between(rnd, 30, 90) * unit
        const from = dir > 0 ? -100 * unit : width + 100 * unit
        const to = dir > 0 ? width + 100 * unit : -100 * unit
        const points = [0, 0.2, 0.4, 0.6, 0.8, 1]
        pool.add(
          bat(between(rnd, 38, 56) * unit, 'var(--fx-sortilege-bat)'),
          points.map((t, i) =>
            key(
              from + (to - from) * t,
              y + Math.sin(t * 10 + k) * amp,
              dir > 0 ? 1 : -1,
              0,
              i === 0 || i === 5 ? 0 : 1,
              t,
            ),
          ),
          { duration: between(rnd, 2400, 3200), delay: j * 300, easing: 'linear' },
        )
      }
    })
  }
  // Ten swirls of embers.
  for (let k = 0; k < 10; k += 1) {
    timeline.at(CLOCK_OFF_MS + k * 1000, () => {
      const cx = between(rnd, 0.12, 0.88) * width
      const cy = between(rnd, 0.28, 0.82) * height
      const count = stage.level === 'full' ? 12 : 6
      for (let i = 0; i < count; i += 1) {
        const a0 = between(rnd, 0, Math.PI * 2)
        const radius = between(rnd, 90, 190) * unit
        const points = [0, 0.25, 0.5, 0.75, 1]
        pool.add(
          ember(between(rnd, 7, 13) * unit, pickOf(rnd, EMBERS)),
          points.map((t) => {
            const r = radius * (1 - (1 - t) ** 2)
            const a = a0 + 0.9 * Math.PI * 2 * t
            return key(
              cx + Math.cos(a) * r,
              cy + Math.sin(a) * r * 0.6 - 60 * unit * t,
              1 - 0.6 * t,
              0,
              t === 0 ? 0 : t === 1 ? 0 : 0.95,
              t,
            )
          }),
          { duration: between(rnd, 1500, 2300), delay: i * 30, easing: 'linear' },
        )
      }
    })
  }
  timeline.at(15_300, () => wordsOut(stage, 900))
  return runOf(timeline, ground, stage)
}
