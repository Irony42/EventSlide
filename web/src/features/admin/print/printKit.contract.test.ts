import { describe, expect, it } from 'vitest'
import TOKENS from '../../../design-system/tokens.css?raw'
import CARD_CSS from './PrintCard.module.css?raw'
import NEW_CSS from './PrintCardNew.module.css?raw'
import INVITATION_NEW_CSS from './PrintInvitationNew.module.css?raw'
import BOCAL_CSS from './PrintInvitationBocal.module.css?raw'
import CARNET_CSS from './PrintInvitationCarnet.module.css?raw'
import CUVEE_CSS from './PrintInvitationCuvee.module.css?raw'
import RONEO_CSS from './PrintInvitationRoneo.module.css?raw'
import {
  INVITATION_ONLY_DESIGNS,
  PRINT_DESIGNS,
  invitationQrShareOf,
  qrShareOf,
} from '../../../lib/print/printDesigns'
import {
  INK_CHROMA,
  INK_LIGHTNESS,
  MIN_MODULE_MM,
  PRINT_FORMAT_SPECS,
  QUIET_ZONE_MODULES,
} from './printKit'

/**
 * `printKit.ts` judges the printed module against the QR sides the stylesheet draws. The two
 * are written twice (the web cannot read a custom property in a pure module), so this test
 * reads `tokens.css` and fails when they diverge, in either direction: a side changed in
 * the stylesheet only would print a QR the 0.6 mm rule never measured.
 *
 * The availability by status is held against the domain by a server-side test,
 * `src/interface/http/presenters/printKitContract.test.ts`.
 */
const token = (name: string): number => {
  const found = new RegExp(`${name}:\\s*([0-9.]+);`).exec(TOKENS)
  if (found?.[1] === undefined) throw new Error(`${name} is not a plain number in tokens.css`)
  return Number(found[1])
}

describe('printKit against tokens.css', () => {
  it('cuts the sheet into the card widths printKit measures the QR on', () => {
    expect(token('--print-card-w')).toBe(PRINT_FORMAT_SPECS.card.cardMm)
    expect(token('--print-card-h')).toBe(PRINT_FORMAT_SPECS.a5.cardMm)
    expect(token('--print-a4-w')).toBe(PRINT_FORMAT_SPECS.a4.cardMm)
  })

  it('fits the copies of each format inside an A4 sheet', () => {
    const w = token('--print-a4-w')
    const h = token('--print-a4-h')
    expect(2 * token('--print-card-w')).toBe(w)
    expect(2 * token('--print-card-h')).toBe(h)
    // Two A5 portraits side by side fill the A4 turned landscape.
    expect(2 * PRINT_FORMAT_SPECS.a5.cardMm).toBe(h)
  })

  it('sizes every printed QR from --qr-share, the number printDesigns declares, and from nothing else', () => {
    const css = CARD_CSS.replace(/\/\*[\s\S]*?\*\//g, '')
    const rules = [...css.matchAll(/([^{}]+)\{([^}]*)\}/g)]
    const qrRule = rules.find(([, selector]) => selector?.trim() === '.qr')
    expect(qrRule?.[2]).toMatch(/inline-size:\s*calc\(var\(--qr-share\) \* 100cqw\)/)
    const resized = rules.filter(
      ([, selector, body]) =>
        (selector ?? '').split(',').some((part) => /\.qr\s*$/.test(part)) &&
        selector?.trim() !== '.qr' &&
        /(inline-size|width)\s*:/.test(body ?? ''),
    )
    expect(resized.map(([, selector]) => selector?.trim())).toEqual([])
  })

  it('never sizes, never styles the QR from the stylesheet of the designs of spec 46: a design only places it', () => {
    const css = NEW_CSS.replace(/\/\*[\s\S]*?\*\//g, '')
    const rules = [...css.matchAll(/([^{}]+)\{([^}]*)\}/g)]
    const naming = rules.filter(([, selector]) => /\.qr(?![\w-])/.test(selector ?? ''))
    expect(naming.map(([, selector]) => selector?.trim())).toEqual([])
  })

  it('never sizes, never styles the QR from the stylesheet of the invitation designs of spec 46 either', () => {
    const css = INVITATION_NEW_CSS.replace(/\/\*[\s\S]*?\*\//g, '')
    const rules = [...css.matchAll(/([^{}]+)\{([^}]*)\}/g)]
    const naming = rules.filter(([, selector]) => /\.qr(?![\w-])/.test(selector ?? ''))
    expect(naming.map(([, selector]) => selector?.trim())).toEqual([])
    expect(INVITATION_NEW_CSS.replace(/\/\*[\s\S]*?\*\//g, '')).not.toMatch(/--pd-paper\s*:/)
  })

  it('gives every invitation-only design a QR of 40 mm or more on the A6 card', () => {
    for (const design of INVITATION_ONLY_DESIGNS) {
      expect(invitationQrShareOf(design)).toBeGreaterThanOrEqual(0.39)
    }
  })

  it('leaves --pd-paper alone in the designs of spec 46, so the QR keeps its true white square', () => {
    expect(NEW_CSS.replace(/\/\*[\s\S]*?\*\//g, '')).not.toMatch(/--pd-paper\s*:/)
    expect(CARD_CSS).toMatch(/\.qr \{[^}]*background: var\(--pd-paper\)/)
    expect(TOKENS).toMatch(/--pd-paper: oklch\(100% 0 0\);/)
  })

  it('draws the QR square of Quine as wide as the share the design declares', () => {
    const zone = /\.qZone \{[^}]*inline-size:\s*([\d.]+)cqw/.exec(NEW_CSS)?.[1]
    expect(Number(zone)).toBeGreaterThanOrEqual(qrShareOf('quine') * 100)
    expect(Number(zone)).toBeLessThan(qrShareOf('quine') * 100 + 0.1)
  })

  it('draws the white square of Carreau at least as wide as the QR it holds, tiles and border apart', () => {
    const medal = /\.cMedal \{[^}]*inline-size:\s*([\d.]+)cqw/.exec(NEW_CSS)?.[1]
    const inset = /\.cSquare \{[^}]*inset:\s*([\d.]+)cqw/.exec(NEW_CSS)?.[1]
    expect(Number(medal) - 2 * Number(inset)).toBeGreaterThanOrEqual(qrShareOf('carreau') * 100)
  })

  it('places the QR of Carreau and Conserve through a wrapper that is centred, never through .qr', () => {
    const css = NEW_CSS.replace(/\/\*[\s\S]*?\*\//g, '')
    for (const wrapper of ['csQr', 'cQr'])
      expect(css).toMatch(new RegExp('\\.' + wrapper + ' \\{[^}]*translate\\(-50%, -50%\\)'))
  })

  it('gives every design a QR of 40 mm or more on the A6 card (share of 0.39 and above)', () => {
    for (const design of PRINT_DESIGNS) expect(qrShareOf(design)).toBeGreaterThanOrEqual(0.39)
  })

  it('inks the event colour at the lightness and chroma printKit measures', () => {
    const found = /--print-ink-accent:\s*oklch\(([\d.]+)%\s+([\d.]+)\s+var\(--accent-hue\)\)/.exec(
      TOKENS,
    )
    if (found?.[1] === undefined || found[2] === undefined) {
      throw new Error('--print-ink-accent is not an oklch of the accent hue in tokens.css')
    }

    expect(Number(found[1]) / 100).toBe(INK_LIGHTNESS)
    expect(Number(found[2])).toBe(INK_CHROMA)
  })

  it('has constants worth contracting', () => {
    expect(QUIET_ZONE_MODULES).toBe(4)
    expect(MIN_MODULE_MM).toBe(0.6)
  })
})

describe('a compound name inside an invitation', () => {
  // `setText` wraps « Saint-Exupéry » in a span of its own, inside whatever span holds the text: a
  // rule that makes every descendant span a block would put each such name on a line by itself.
  it.each([
    ['New', INVITATION_NEW_CSS],
    ['Bocal', BOCAL_CSS],
    ['Carnet', CARNET_CSS],
    ['Cuvée', CUVEE_CSS],
    ['Ronéo', RONEO_CSS],
  ])('is never turned into a block by a descendant rule (%s)', (_sheet, css) => {
    const rules = [...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    const offending = rules
      .filter(([, , body]) => /display:\s*(block|flex|grid)/.test(body ?? ''))
      .flatMap(([, selectors]) => (selectors ?? '').split(','))
      .map((selector) => selector.trim())
      .filter((selector) => /[^\s>+~]\s+span(?::[\w-]+(?:\([^)]*\))?)*$/.test(selector))

    expect(offending).toEqual([])
  })
})
