/**
 * Billet doux, Saint-Valentin (15.5 s, at midnight on 14/02 on the wall machine's clock). An envelope rises
 * and its wax seal beats; at midnight the seal cracks in a puff of hearts, the flap opens, the letter slides
 * up with « Joyeuse Saint-Valentin », and hearts and petals rise and fall around it.
 * Faithful to the « Moments » tab of `ambiances-nuit-wahou-2026-12-11`.
 */
import { heart, petal } from '../../../lib/particles/sprites'
import { sparkBurst } from '../../../lib/particles/effects'
import { between, createTimeline, groundOf, key, pickOf, prop, runOf } from './kit'
import type { MomentScript } from './kit'

export const VALENTINE_CAP = 90
/** The midnight, from the start of the window: the seal cracks then. */
export const VALENTINE_MIDNIGHT_MS = 3500
const HEARTS = [
  'var(--fx-billetdoux-heart)',
  'var(--fx-billetdoux-pink)',
  'var(--fx-billetdoux-heart-light)',
  'var(--fx-billetdoux-seal)',
] as const
const PETALS = [
  'var(--fx-billetdoux-petal)',
  'var(--fx-billetdoux-petal-light)',
  'var(--fx-billetdoux-blush)',
] as const

export const playValentine: MomentScript = (stage, offsetMs) => {
  const timeline = createTimeline(stage, offsetMs)
  const ground = groundOf(stage, VALENTINE_CAP)
  const { pool, width, height, unit, rnd } = ground
  const w = 360 * unit
  const h = 230 * unit
  let envelope: HTMLElement | null = null
  let letter: HTMLElement | null = null
  let flap: HTMLElement | null = null
  let seal: HTMLElement | null = null

  timeline.at(300, () => {
    envelope = prop(stage.extra, {
      left: `${(width - w) / 2}px`,
      top: `${height * 0.46}px`,
      width: `${w}px`,
      height: `${h}px`,
    })
    const part = (style: Partial<CSSStyleDeclaration>): HTMLElement =>
      prop(envelope as HTMLElement, style)
    part({
      inset: '0',
      borderRadius: '6px',
      background:
        'linear-gradient(145deg, var(--fx-billetdoux-envelope), var(--fx-billetdoux-envelope-deep))',
      boxShadow: '0 24px 50px var(--fx-billetdoux-seal-deep)',
    })
    letter = part({
      left: `${26 * unit}px`,
      right: `${26 * unit}px`,
      top: `${20 * unit}px`,
      height: `${196 * unit}px`,
      zIndex: '1',
      background: 'var(--fx-billetdoux-cream)',
      borderRadius: '4px',
      boxShadow: '0 2px 10px var(--fx-billetdoux-seal-deep)',
      textAlign: 'center',
      paddingTop: `${34 * unit}px`,
      color: 'var(--fx-billetdoux-seal-deep)',
      fontFamily: 'var(--font-carton)',
    })
    const small = document.createElement('small')
    small.textContent = stage.words.caption
    small.style.display = 'block'
    small.style.fontSize = `${17 * unit}px`
    small.style.letterSpacing = '0.24em'
    small.style.textTransform = 'uppercase'
    const title = document.createElement('span')
    title.textContent = stage.words.title
    Object.assign(title.style, {
      display: 'block',
      marginTop: `${8 * unit}px`,
      fontStyle: 'italic',
      fontSize: `${40 * unit}px`,
      lineHeight: '1.05',
      textWrap: 'balance',
      padding: `0 ${14 * unit}px`,
    })
    const mark = document.createElement('em')
    mark.textContent = '♥'
    Object.assign(mark.style, {
      display: 'block',
      fontStyle: 'normal',
      fontSize: `${26 * unit}px`,
      color: 'var(--fx-billetdoux-heart)',
    })
    letter.append(small, title, mark)
    part({
      inset: '0',
      zIndex: '2',
      borderRadius: '6px',
      clipPath: 'polygon(0 100%, 0 0, 50% 54%, 100% 0, 100% 100%)',
      background:
        'linear-gradient(180deg, var(--fx-billetdoux-envelope-front), var(--fx-billetdoux-envelope-deep))',
    })
    flap = part({
      inset: '0',
      zIndex: '3',
      transformOrigin: '50% 0',
      clipPath: 'polygon(0 0, 100% 0, 50% 62%)',
      background:
        'linear-gradient(180deg, var(--fx-billetdoux-envelope-flap), var(--fx-billetdoux-envelope-deep))',
    })
    seal = part({
      left: `${(w - 54 * unit) / 2}px`,
      top: `${112 * unit}px`,
      width: `${54 * unit}px`,
      height: `${54 * unit}px`,
      zIndex: '4',
      clipPath:
        'polygon(50% 0, 70% 6%, 90% 20%, 100% 42%, 96% 66%, 82% 88%, 58% 100%, 34% 96%, 12% 82%, 0 58%, 6% 32%, 24% 10%)',
      background:
        'radial-gradient(circle at 36% 30%, var(--fx-billetdoux-heart-light), var(--fx-billetdoux-seal) 52%, var(--fx-billetdoux-seal-deep))',
    })
    envelope.animate?.(
      [
        { opacity: 0, transform: `translateY(${60 * unit}px) scale(.7)` },
        { opacity: 1, transform: 'none' },
      ],
      { duration: 1100, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'both' },
    )
    seal.animate?.(
      [
        { transform: 'scale(1)' },
        { transform: 'scale(1.14)', offset: 0.2 },
        { transform: 'scale(1)', offset: 0.4 },
        { transform: 'scale(1.14)', offset: 0.6 },
        { transform: 'scale(1)' },
      ],
      { duration: 1500, delay: 700, easing: 'ease-in-out', iterations: 2 },
    )
  })
  timeline.at(VALENTINE_MIDNIGHT_MS, () => {
    seal?.animate?.(
      [
        { transform: 'scale(1)', opacity: 1 },
        { transform: 'scale(1.5)', opacity: 0 },
      ],
      { duration: 500, fill: 'forwards' },
    )
    const cx = width / 2
    const cy = height * 0.55
    for (let i = 0; i < 12; i += 1) {
      const angle = between(rnd, 200, 340) * (Math.PI / 180)
      const distance = between(rnd, 120, 280) * unit
      pool.add(
        heart(between(rnd, 12, 24) * unit, pickOf(rnd, HEARTS)),
        [
          key(cx, cy, 0.3, 0, 0),
          key(cx + Math.cos(angle) * distance, cy + Math.sin(angle) * distance, 1, 0, 1, 0.4),
          key(
            cx + Math.cos(angle) * distance * 1.2,
            cy + Math.sin(angle) * distance * 1.2 + 80 * unit,
            0.6,
            0,
            0,
          ),
        ],
        { duration: between(rnd, 1200, 1900), easing: 'cubic-bezier(.12,.7,.3,1)' },
      )
    }
    flap?.animate?.([{ transform: 'scaleY(1)' }, { transform: 'scaleY(-1)' }], {
      duration: 800,
      fill: 'forwards',
      easing: 'ease-in-out',
    })
  })
  timeline.at(VALENTINE_MIDNIGHT_MS + 380, () => {
    if (flap !== null) flap.style.zIndex = '0'
  })
  timeline.at(VALENTINE_MIDNIGHT_MS + 900, () => {
    letter?.animate?.(
      [{ transform: 'translateY(0)' }, { transform: `translateY(${-175 * unit}px)` }],
      {
        duration: 1300,
        fill: 'forwards',
        easing: 'cubic-bezier(.3,.8,.3,1)',
      },
    )
  })
  for (let k = 0; k < 22; k += 1) {
    timeline.at(VALENTINE_MIDNIGHT_MS + 900 + k * 520, () => {
      for (let i = 0; i < (stage.level === 'full' ? 3 : 1); i += 1) {
        const x = between(rnd, 0.06, 0.94) * width
        pool.add(
          heart(between(rnd, 16, 42) * unit, pickOf(rnd, HEARTS)),
          [
            key(x, height, 0.4, 0, 0),
            key(x + between(rnd, -80, 80) * unit, height * 0.62, 0.9, 0, 0.95, 0.2),
            key(x + between(rnd, -120, 120) * unit, -20 * unit, 1, 0, 0),
          ],
          { duration: between(rnd, 3000, 4400), delay: between(rnd, 0, 300), easing: 'linear' },
        )
      }
      if (k % 2 === 0) {
        for (let i = 0; i < 3; i += 1) {
          const x = between(rnd, 0.04, 0.96) * width
          const sway = between(rnd, -70, 70) * unit
          pool.add(
            petal(between(rnd, 14, 24) * unit, pickOf(rnd, PETALS)),
            [
              key(x, -20 * unit, 1, 0, 0),
              key(x + sway * 0.4, height * 0.1, 1, 60, 1, 0.06),
              key(x + sway, height + 30 * unit, 1, 400, 0.9),
            ],
            { duration: between(rnd, 3000, 4200), delay: i * 90, easing: 'linear' },
          )
        }
      }
    })
  }
  timeline.at(VALENTINE_MIDNIGHT_MS + 900, () => {
    sparkBurst(pool, ground, width / 2, height * 0.5, 14, {
      colours: HEARTS,
      speed: [100, 240],
      gravity: 80,
      star: 0.2,
    })
  })
  timeline.at(14_400, () => {
    envelope?.animate?.(
      [
        { opacity: 1, transform: 'none' },
        { opacity: 0, transform: `translateY(${-30 * unit}px)` },
      ],
      { duration: 900, fill: 'forwards' },
    )
  })
  return runOf(timeline, ground, stage)
}
