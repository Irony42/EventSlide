import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { cx } from '../../../design-system/classNames'
import { useLocale, useTranslations } from '../../../lib/i18n/useTranslations'
import { digitBaseline, digitOf, digitSize, digitX } from '../../../lib/print/placeDigits'
import { TEXT_FLOOR_CQW } from '../../../lib/print/printDesigns'
import { quineGrid, quineMarks, type QuineCell } from '../../../lib/print/quineGrid'
import { setText } from '../../../lib/print/typography'
import type { DesignProps } from './PrintCard'
import styles from './PrintCardNew.module.css'

/**
 * The designs of spec 46 (the 2026 lot of table cards): Quine and Grille so far, one function each.
 *
 * Every text of a design is a box that carries `data-text` (the tests read the boxes by it),
 * `data-fit` (shrinks to its box), `data-fit-floor` (2.35cqw, 7 pt on an A6: where it stops) and
 * `data-fit-strict` (it is then never cut: the hook reports `data-clipped` instead). A glyph that
 * is drawing rather than text (the figure of Grille, the numbers of Quine's squares) carries
 * `data-ornament` instead. `fitAudit.ts` holds each design to it.
 */

/** What every text box of these designs carries. */
export const TEXT = {
  'data-text': '',
  'data-fit': '',
  'data-fit-floor': String(TEXT_FLOOR_CQW),
  'data-fit-strict': '',
} as const

/** The language of the card tells whether French spacing applies; a compound name never breaks. */
export function useSetText(): (text: string) => ReactNode {
  const { locale } = useLocale()
  return (text) => setText(text, locale, styles['nb'])
}

/** One text box: the size is the stylesheet's, the text only shrinks inside it. */
function Text({
  className,
  children,
  as: Tag = 'div',
  ...rest
}: {
  readonly className: string | undefined
  readonly children: ReactNode
  readonly as?: 'div' | 'p'
  readonly 'data-household-name'?: true
  /** An address: it may break at a hyphen (a compound name never does). */
  readonly 'data-address'?: true
}) {
  return (
    <Tag className={cx(styles['box'], className)} {...TEXT} {...rest}>
      <span>{children}</span>
    </Tag>
  )
}

/**
 * The line a card prints for a phone that cannot read the QR (code and address). It is not run
 * through `setText`: French spacing comes from the translation's own no-break space, and an address
 * may break at its hyphens, which is what a long one needs. The box holds two lines.
 */
function NewFallback({
  joinCode,
  address,
  className,
}: Pick<DesignProps, 'joinCode' | 'address'> & { readonly className: string | undefined }) {
  const t = useTranslations()
  return (
    <Text as="p" className={cx(styles['fallback'], className)} data-address>
      {address === null ? joinCode : t.printKit.fallback(joinCode, address)}
    </Text>
  )
}

/** The household's name, when the card is one household's: `[data-household-name]`, fitted like any text. */
function Household({
  name,
  className,
}: {
  readonly name: string | undefined
  readonly className: string | undefined
}) {
  const set = useSetText()
  if (name === undefined) return null
  return (
    <Text as="p" className={className} data-household-name>
      {set(name)}
    </Text>
  )
}

const TOKEN_CLASS = {
  green: 'qTokenGreen',
  pink: 'qTokenPink',
  yellow: 'qTokenYellow',
} as const

/** A cell of the card: a number, perhaps under a token. The numbers are drawing, not text. */
function QuineSquare({
  value,
  row,
  column,
  token,
}: {
  readonly value: number
  readonly row: number
  readonly column: number
  readonly token: keyof typeof TOKEN_CLASS | null
}) {
  return (
    <div
      className={styles['qCell']}
      data-ornament=""
      data-column={column}
      data-on={token ?? undefined}
      style={{ gridArea: `${row + 1} / ${column + 1}` }}
    >
      {token === null ? null : (
        <span className={cx(styles['qToken'], styles[TOKEN_CLASS[token]])} />
      )}
      <i>{value}</i>
    </div>
  )
}

/**
 * Quine: the association's bingo card. The numbers come from the evening's join code (the same code
 * is the same card), the QR stands on the 3 x 3 squares at the centre, ten tokens and a strike
 * across the last row are the joke. Needs no photograph and no word from the host.
 */
export function Quine({ texts, qr, joinCode, address, household }: DesignProps) {
  const t = useTranslations()
  const set = useSetText()
  // One word and a mark, set on two lines in the round sticker.
  const [word = '', mark = ''] = t.printKit.designs.quine.sticker.split('\n')
  const sticker = (
    <>
      {word}
      <br />
      {mark}
    </>
  )
  const grid = quineGrid(joinCode)
  const marks = quineMarks(joinCode, grid)
  const cells: ReactNode[] = []
  grid.forEach((cols, row) =>
    cols.forEach((cell: QuineCell, column) => {
      if (cell === null) return
      if (cell === 0) {
        cells.push(
          <div
            key={`${row},${column}`}
            className={cx(styles['qCell'], styles['qFree'])}
            data-ornament=""
            style={{ gridArea: `${row + 1} / ${column + 1}` }}
          >
            <div className={styles['qFreeStack']}>
              <Text className={styles['qFreeWord']}>{set(t.printKit.designs.quine.free)}</Text>
              {texts.table === null ? null : (
                <Text className={styles['qFreeTable']}>{set(texts.table)}</Text>
              )}
            </div>
          </div>,
        )
        return
      }
      const token = marks.has(`${row},${column}`)
        ? (['green', 'pink', 'yellow'] as const)[(row + column) % 3]
        : null
      cells.push(
        <QuineSquare
          key={`${row},${column}`}
          value={cell}
          row={row}
          column={column}
          token={token ?? null}
        />,
      )
    }),
  )
  return (
    <div className={styles['face']}>
      <div className={styles['qBand']} data-ornament="">
        <Text className={styles['qTitle']}>{set(texts.title)}</Text>
      </div>
      <div className={styles['qSticker']} data-ornament="">
        <Text className={styles['qStickerText']}>{sticker}</Text>
      </div>
      <div className={styles['qGrid']}>{cells}</div>
      <div className={styles['qZone']} data-ornament="">
        {qr}
      </div>
      <svg className={styles['qStrike']} viewBox="0 0 86.8 14.67" aria-hidden="true">
        <path
          d="M1.2 8.6C20 5.6 52 10.2 85.6 6.2"
          fill="none"
          strokeWidth="1"
          strokeLinecap="round"
        />
      </svg>
      <div className={styles['qFoot']}>
        <Text className={styles['qTag']}>{set(texts.tagline)}</Text>
        {texts.date === null ? null : <Text className={styles['qDate']}>{set(texts.date)}</Text>}
      </div>
      <Household name={household} className={styles['qHousehold']} />
      <NewFallback joinCode={joinCode} address={address} className={styles['qFallback']} />
    </div>
  )
}

/**
 * The big figure of Grille, set so that the right edge of the card cuts it. Its width is measured
 * once the face is in (an SVG `getBBox`), and the figure is pushed so that the last sign stays
 * three quarters in view; it is drawing, never text, and the only thing a card may cut.
 */
function GrilleFigure({ figure }: { readonly figure: string }) {
  const text = useRef<SVGTextElement>(null)
  const [x, setX] = useState(20)
  const signs = figure.length
  const isNumber = /^\d+$/.test(figure)
  const size = digitSize(signs)
  useLayoutEffect(() => {
    const element = text.current
    if (element === null) return
    const place = () => {
      if (typeof element.getBBox !== 'function') return
      const width = element.getBBox().width
      if (width > 0) setX(digitX(width, signs, isNumber))
    }
    place()
    let cancelled = false
    void document.fonts?.ready.then(() => {
      if (!cancelled) place()
    })
    return () => {
      cancelled = true
    }
  }, [figure, signs, isNumber])
  return (
    <text
      ref={text}
      className={styles['gDigit']}
      x={x.toFixed(2)}
      y={digitBaseline(size).toFixed(1)}
      style={{ fontSize: `${size}px` }}
      data-ornament=""
      data-overlay="the figure sits under the disc and behind the right edge of the card: a drawing"
    >
      {figure}
    </text>
  )
}

/**
 * Grille: the Swiss poster. One giant figure (the title's number, else its first letter) cut by the
 * right edge, a disc over it (flat, or its outline), a single column of text on the left, and the
 * code's own text running up the left edge. No frame.
 */
export function Grille({ texts, qr, joinCode, address, household, disc }: DesignProps) {
  const t = useTranslations()
  const set = useSetText()
  const date = texts.date
  // "Saturday 14 June, village hall" and "14 June 2026 · Domaine des Tilleuls": the day first, the rest below.
  const [first = '', ...others] = date === null ? [] : date.split(/\s*·\s*|,\s+/).filter(Boolean)
  const rest = others.join(', ')
  const typed = address === null ? joinCode : t.printKit.fallback(joinCode, address)
  return (
    <div className={styles['face']}>
      <svg className={styles['gSvg']} viewBox="0 0 90.4 131.8" aria-hidden="true">
        <GrilleFigure figure={digitOf(texts.title)} />
        <circle
          className={disc === 'outline' ? styles['gDiscLine'] : styles['gDisc']}
          cx="79"
          cy="71"
          r="25"
          data-ornament=""
          data-disc={disc}
        />
      </svg>
      <Text className={styles['gTitle']}>{set(texts.title)}</Text>
      {date === null ? null : (
        <Text className={styles['gDate']}>
          {set(first)}
          {rest === '' ? null : (
            <>
              <br />
              {set(rest)}
            </>
          )}
        </Text>
      )}
      <div className={styles['gQr']}>{qr}</div>
      <Household name={household} className={styles['gHousehold']} />
      <Text className={styles['gTagline']}>{set(texts.tagline)}</Text>
      <Text as="p" className={styles['gVertical']} data-address>
        {texts.table === null ? null : (
          <>
            <span className={styles['gTable']}>{set(texts.table)}</span>
            {' \u00b7 '}
          </>
        )}
        {typed}
      </Text>
    </div>
  )
}
