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
/** The words come out on the letter from this time on (the paper rises, they fade in over its second half). */
export const VALENTINE_WORDS_MS = VALENTINE_MIDNIGHT_MS + 900
/**
 * The envelope and its letter, in mock-up pixels: the envelope's width and height and its top as a share of the
 * stage's height; the letter's inset in it, its top and height, and how far it rises out of it.
 */
export const VALENTINE_ENVELOPE = {
  width: 360,
  height: 230,
  top: 0.46,
  inset: 26,
  letterTop: 20,
  letterHeight: 196,
  rise: 175,
} as const

/**
 * The room of the letter, risen, and of its envelope, in pixels of the stage: the card's words are the
 * moment's words, and no heart or petal crosses the card or the envelope under it (art review of 12/12: a
 * heart sat on « Saint-Valentin », a petal next to « Joyeuse »).
 */
export const valentineRoom = (width: number, height: number, unit: number) => {
  const e = VALENTINE_ENVELOPE
  const margin = 14 * unit
  const top = height * e.top
  return {
    x0: (width - e.width * unit) / 2 - margin,
    x1: (width + e.width * unit) / 2 + margin,
    y0: top + (e.letterTop - e.rise) * unit - margin,
    y1: top + e.height * unit + margin,
  }
}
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
  const ground = groundOf(stage, VALENTINE_CAP, timeline, { words: false })
  const { pool, width, height, unit, rnd } = ground
  const w = VALENTINE_ENVELOPE.width * unit
  const h = VALENTINE_ENVELOPE.height * unit
  ground.keepClear({ rect: valentineRoom(width, height, unit), fromMs: VALENTINE_WORDS_MS })
  let envelope: HTMLElement | null = null
  let letter: HTMLElement | null = null
  let flap: HTMLElement | null = null
  let seal: HTMLElement | null = null
  let words: HTMLElement[] = []
  let shade: HTMLElement | null = null

  timeline.at(300, () => {
    envelope = prop(stage.extra, {
      left: `${(width - w) / 2}px`,
      top: `${height * VALENTINE_ENVELOPE.top}px`,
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
      left: `${VALENTINE_ENVELOPE.inset * unit}px`,
      right: `${VALENTINE_ENVELOPE.inset * unit}px`,
      top: `${VALENTINE_ENVELOPE.letterTop * unit}px`,
      height: `${VALENTINE_ENVELOPE.letterHeight * unit}px`,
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
    // Each word stays whole: « Saint-Valentin » never breaks at its hyphen.
    stage.words.title.split(' ').forEach((word, index) => {
      if (index > 0) title.append(' ')
      const whole = document.createElement('span')
      whole.textContent = word
      whole.style.whiteSpace = 'nowrap'
      title.append(whole)
    })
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
    // The words only appear once the paper has risen above the pocket (they would be cut by its V).
    words = [small, title, mark]
    for (const node of words) node.style.opacity = '0'
    part({
      inset: '0',
      zIndex: '2',
      borderRadius: '6px',
      clipPath: 'polygon(0 100%, 0 0, 50% 54%, 100% 0, 100% 100%)',
      background:
        'linear-gradient(180deg, var(--fx-billetdoux-envelope-front), var(--fx-billetdoux-envelope-deep))',
    })
    // The flap's shadow on the pocket, a hand's breadth under its edge, and a darker fold at its foot.
    shade = part({
      inset: '0',
      zIndex: '2',
      top: `${7 * unit}px`,
      clipPath: 'polygon(0 0, 100% 0, 50% 62%)',
      background: 'var(--fx-billetdoux-seal-deep)',
      opacity: '0.38',
    })
    flap = part({
      inset: '0',
      zIndex: '3',
      transformOrigin: '50% 0',
      clipPath: 'polygon(0 0, 100% 0, 50% 62%)',
      background:
        'linear-gradient(180deg, var(--fx-billetdoux-envelope-flap) 0%, var(--fx-billetdoux-envelope-flap) 55%, var(--fx-billetdoux-envelope-deep) 100%)',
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
        // Gone before the words come out on the letter (they are not kept clear of it: they burst from the seal).
        { duration: between(rnd, 1000, 1400), easing: 'cubic-bezier(.12,.7,.3,1)' },
      )
    }
    shade?.animate?.([{ opacity: 0.38 }, { opacity: 0 }], { duration: 400, fill: 'forwards' })
    flap?.animate?.([{ transform: 'scaleY(1)' }, { transform: 'scaleY(-1)' }], {
      duration: 800,
      fill: 'forwards',
      easing: 'ease-in-out',
    })
  })
  timeline.at(VALENTINE_MIDNIGHT_MS + 380, () => {
    if (flap !== null) flap.style.zIndex = '0'
  })
  timeline.at(VALENTINE_WORDS_MS, () => {
    for (const node of words) {
      if (typeof node.animate === 'function')
        node.animate([{ opacity: 0 }, { opacity: 0, offset: 0.5 }, { opacity: 1 }], {
          duration: 1300,
          fill: 'forwards',
        })
      else node.style.opacity = '1'
    }
    letter?.animate?.(
      [
        { transform: 'translateY(0)' },
        { transform: `translateY(${-VALENTINE_ENVELOPE.rise * unit}px)` },
      ],
      {
        duration: 1300,
        fill: 'forwards',
        easing: 'cubic-bezier(.3,.8,.3,1)',
      },
    )
  })
  for (let k = 0; k < 22; k += 1) {
    timeline.at(VALENTINE_WORDS_MS + k * 520, () => {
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
  timeline.at(VALENTINE_WORDS_MS, () => {
    // Two sprays of light on either side of the envelope as the letter comes out (the middle is the card's).
    for (const side of [-1, 1] as const) {
      sparkBurst(pool, ground, width / 2 + side * (w / 2 + 70 * unit), height * 0.5, 8, {
        colours: HEARTS,
        speed: [100, 240],
        gravity: 80,
        star: 0.2,
      })
    }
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
