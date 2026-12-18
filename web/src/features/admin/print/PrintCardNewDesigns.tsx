import {
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react'
import { cx } from '../../../design-system/classNames'
import { useLocale, useTranslations } from '../../../lib/i18n/useTranslations'
import { digitBaseline, digitOf, digitSize, digitX } from '../../../lib/print/placeDigits'
import {
  dayOf,
  fanzineCut,
  splitDate,
  tableNumber,
  yearOf,
  type CutStyle,
} from '../../../lib/print/designData'
import { discsPath, halftoneSize } from '../../../lib/print/halftone'
import { TEXT_FLOOR_CQW } from '../../../lib/print/printDesigns'
import {
  BLOCK_SIZE,
  GROUT,
  tileBlock,
  type TileFill,
  type TileShape,
} from '../../../lib/print/tiles'
import { quineGrid, quineMarks, type QuineCell } from '../../../lib/print/quineGrid'
import { setText } from '../../../lib/print/typography'
import type { DesignProps } from './PrintCard'
import { useHalftone } from './useHalftone'
import styles from './PrintCardNew.module.css'

/**
 * The designs of spec 46 (the 2026 lot of table cards): Quine, Carreau, Conserve, Fanzine and Grille, one function each.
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

/* ================================================================== Carreau: the cement tile */

const TILE_CLASS: Readonly<Record<TileFill, string | undefined>> = {
  one: styles['tl1'],
  two: styles['tl2'],
  three: styles['tl3'],
  paper: styles['tlP'],
}

function TileShapes({ shapes }: { readonly shapes: readonly TileShape[] }) {
  return (
    <>
      {shapes.map((shape, index) => {
        const className = TILE_CLASS[shape.fill]
        switch (shape.tag) {
          case 'rect':
            return (
              <rect
                key={index}
                className={className}
                x={shape.x}
                y={shape.y}
                width={shape.w}
                height={shape.h}
              />
            )
          case 'ellipse':
            return (
              <ellipse
                key={index}
                className={className}
                cx={shape.cx}
                cy={shape.cy}
                rx={shape.rx}
                ry={shape.ry}
                transform={`rotate(${shape.rotate} 100 100)`}
              />
            )
          case 'circle':
            return (
              <circle key={index} className={className} cx={shape.cx} cy={shape.cy} r={shape.r} />
            )
          case 'path':
            return <path key={index} className={className} d={shape.d} />
        }
      })}
    </>
  )
}

/** The 2 x 2 tile block as a repeating pattern, joints on top. `scale` shrinks it for the medallion. */
function TilePattern({
  id,
  shapes,
  scale,
}: {
  readonly id: string
  readonly shapes: readonly TileShape[]
  readonly scale?: number
}) {
  return (
    <defs>
      <pattern
        id={id}
        width={BLOCK_SIZE}
        height={BLOCK_SIZE}
        patternUnits="userSpaceOnUse"
        {...(scale === undefined ? {} : { patternTransform: `scale(${scale})` })}
      >
        <TileShapes shapes={shapes} />
        <path className={styles['tlG']} d={GROUT} />
      </pattern>
    </defs>
  )
}

/**
 * Carreau: a cement tile. A border of tiles (two wide, or one) in one of three patterns drawn in
 * SVG, an opening with the title, the tagline, a medallion that holds the QR on a white square (no
 * tile under it: its quiet zone stays white), the day between two rules, and the table.
 */
export function Carreau({ texts, qr, joinCode, address, household, motif, border }: DesignProps) {
  const set = useSetText()
  const id = useId().replace(/:/g, '')
  const shapes = useMemo(() => tileBlock(motif), [motif])
  // The border is two tiles wide, or one: 100 units of the 1200 x 1800 sheet a tile.
  const edge = border === 'full' ? 200 : 100
  const day = dayOf(texts.date)
  return (
    <div className={styles['face']}>
      <svg
        className={styles['cBord']}
        viewBox="0 0 1200 1800"
        preserveAspectRatio="none"
        aria-hidden="true"
        data-ornament=""
      >
        <TilePattern id={`p${id}`} shapes={shapes} />
        <path
          fill={`url(#p${id})`}
          fillRule="evenodd"
          d={`M0 0H1200V1800H0Z M${edge} ${edge}H${1200 - edge}V${1800 - edge}H${edge}Z`}
        />
        <rect
          className={styles['cIron']}
          x={edge}
          y={edge}
          width={1200 - 2 * edge}
          height={1800 - 2 * edge}
        />
      </svg>
      <div className={styles['cIn']} data-border={border}>
        <Text className={cx(styles['cFlow'], styles['cTitle'])}>{set(texts.title)}</Text>
        <Text className={cx(styles['cFlow'], styles['cTag'])}>{set(texts.tagline)}</Text>
        <div className={styles['cMedal']} data-ornament="">
          <svg viewBox="0 0 800 800" aria-hidden="true">
            <TilePattern id={`m${id}`} shapes={shapes} scale={0.5} />
            <path fill={`url(#m${id})`} fillRule="evenodd" d="M0 0H800V800H0Z M50 50H750V750H50Z" />
            <rect className={styles['cIron']} x="2.5" y="2.5" width="795" height="795" />
            <rect className={styles['cIron']} x="50" y="50" width="700" height="700" />
          </svg>
          <div className={styles['cSquare']} />
          <div className={styles['cQr']}>{qr}</div>
        </div>
        <div className={styles['cFoot']}>
          {day === null ? null : (
            <div className={styles['cDateRow']}>
              <Text className={styles['cDate']}>{set(day)}</Text>
            </div>
          )}
          {household !== undefined ? (
            <Household name={household} className={cx(styles['cFlow'], styles['cNote'])} />
          ) : texts.table === null ? null : (
            <Text className={cx(styles['cFlow'], styles['cNote'])}>{set(texts.table)}</Text>
          )}
          <NewFallback joinCode={joinCode} address={address} className={styles['cFallback']} />
        </div>
      </div>
    </div>
  )
}

/* ================================================================== Conserve: the vintage tin */

/** The key of the tin, drawn in strokes along the top edge. */
function TinKey() {
  return (
    <div className={styles['csKey']} data-ornament="">
      <svg viewBox="0 0 90.4 9" aria-hidden="true">
        <path d="M0 3.7H27M0 5.3H27M63.4 3.7H90.4M63.4 5.3H90.4" strokeWidth="0.4" />
        <ellipse cx="33" cy="4.5" rx="5.2" ry="3.6" />
        <ellipse cx="33" cy="4.5" rx="2.2" ry="1.4" strokeWidth="0.6" />
        <path d="M38.2 4.5H54.4" />
        <path d="M42 3.2V4.5M45 3.2V4.5M48 3.2V4.5" strokeWidth="0.5" />
        <circle cx="57" cy="4.5" r="2.6" />
        <circle cx="57" cy="4.5" r="0.7" strokeWidth="0.5" />
      </svg>
    </div>
  )
}

/** A medal: a 22-point star, two lines of fixed words in it. */
const STAR = Array.from({ length: 44 }, (_, i) => {
  const angle = (Math.PI * i) / 22
  const radius = i % 2 === 1 ? 7.35 : 8.1
  return `${(radius * Math.cos(angle)).toFixed(2)},${(radius * Math.sin(angle)).toFixed(2)} `
})
  .join('')
  .trim()

function Medal({
  first,
  second,
  small = false,
}: {
  readonly first: string
  readonly second: string
  readonly small?: boolean
}) {
  const set = useSetText()
  return (
    <div className={styles['csMedal']} data-ornament="">
      <svg viewBox="-8.2 -8.2 16.4 16.4" aria-hidden="true">
        <polygon className={styles['mdGold']} points={STAR} />
        <circle className={styles['mdIn']} r="6.2" />
      </svg>
      <Text className={cx(styles['mdLine1'], small && styles['mdSmall'])}>{set(first)}</Text>
      <Text className={cx(styles['mdLine2'], small && styles['mdSmall'])}>{set(second)}</Text>
    </div>
  )
}

/**
 * Conserve: a vintage tin of sardines. The key, a red band with the title, the tagline, an oval with
 * the QR (the vintage over it, the year under it), three medals, the host's word as the list of
 * ingredients, and the net weight with the day. Solid, or lines only.
 */
export function Conserve({ texts, qr, joinCode, address, household, variant }: DesignProps) {
  const t = useTranslations()
  const words = t.printKit.designs.conserve
  const set = useSetText()
  const year = yearOf(texts.date, new Date())
  const day = dayOf(texts.date)
  const table = tableNumber(texts.table)
  const [limited1 = '', limited2 = ''] = words.limited.split('\n')
  const [contest1 = '', contest2 = ''] = words.contest.split('\n')
  return (
    <div className={styles['face']} data-variant={variant}>
      <TinKey />
      <div className={styles['csBand']} data-ornament="">
        <Text className={styles['csTitle']}>{set(texts.title)}</Text>
      </div>
      <Text className={styles['csTag']}>{set(texts.tagline)}</Text>
      <div className={styles['csOval']} data-ornament="">
        <svg viewBox="0 0 82 66" aria-hidden="true">
          <ellipse className={styles['ovWhite']} cx="41" cy="33" rx="40.6" ry="32.6" />
          <ellipse className={styles['ovFill']} cx="41" cy="33" rx="38.6" ry="30.6" />
          <ellipse className={styles['ovFillet']} cx="41" cy="33" rx="36.6" ry="28.6" />
        </svg>
        <Text className={styles['csVintage']}>{set(words.vintage)}</Text>
        <div className={styles['csQr']}>{qr}</div>
        <Text className={styles['csYear']}>{year}</Text>
      </div>
      <div className={styles['csMedals']}>
        <Medal first={limited1} second={limited2} />
        <Medal first={contest1} second={contest2} />
        <Medal
          small
          first={words.grandPrize}
          second={table !== null && table.length <= 3 ? words.tableNo(table) : words.evening}
        />
      </div>
      {texts.note === null ? null : (
        <Text className={styles['csIngredients']}>
          <b>{set(words.ingredients)}</b> {set(texts.note)}
        </Text>
      )}
      <div className={styles['csFoot']}>
        {household === undefined ? (
          <Text className={styles['csNet']}>{set(words.net)}</Text>
        ) : (
          <Household name={household} className={styles['csHousehold']} />
        )}
        {day === null ? null : <Text className={styles['csDate']}>{set(day)}</Text>}
        <NewFallback joinCode={joinCode} address={address} className={styles['csFallback']} />
      </div>
    </div>
  )
}

/* ================================================================== Fanzine: the office photocopy */

const CUT_CLASS: Readonly<Record<CutStyle, string | undefined>> = {
  slab: styles['fSlab'],
  type: styles['fType'],
  hand: styles['fHand'],
  solid: styles['fSolid'],
}

/** The frame inside its rule: 72 x 42 cqw less the 0.35 border on each side. */
const PHOTO_ASPECT = (72 - 0.7) / (42 - 0.7)

/** Monogram size in cqw: two signs fill the frame, more shrink to stay inside it. */
const monogramSize = (monogram: string): number => Math.min(40, 120 / Math.max(1, monogram.length))

/**
 * Fanzine: a photocopy from the office. The title as cut-out words (each on its own scrap of paper,
 * tilted by a generator seeded by the title), the photograph in halftone with two pieces of tape
 * (the monogram without one), the QR with a rule, a typed strip (the date highlighted, the table,
 * the tagline, the code to type) and a word in marker.
 */
export function Fanzine({
  texts,
  qr,
  joinCode,
  address,
  household,
  photoUrl,
  focusX,
  focusY,
  monogram,
}: DesignProps) {
  const set = useSetText()
  const cut = useMemo(() => fanzineCut(texts.title), [texts.title])
  const [first = '', ...rest] = splitDate(texts.date)
  // The photograph as a halftone: vector dots in ink, never a bitmap (sharp on an A3, one ink). A picture
  // the page cannot read yet leaves the white frame.
  const halftone = useHalftone(photoUrl, PHOTO_ASPECT, focusX, focusY)
  const { width, height } = halftoneSize(PHOTO_ASPECT)
  const dots = useMemo(() => (halftone === null ? '' : discsPath(halftone.discs)), [halftone])
  return (
    <div className={styles['face']}>
      <div
        className={styles['fStreak']}
        data-ornament=""
        data-overlay="a photocopier streak behind the text: paper texture, not a frame"
      />
      <div className={cx(styles['box'], styles['fTitle'])} {...TEXT}>
        {cut.words.map((word, index) => (
          <span
            key={index}
            className={styles['fWord']}
            style={{ '--r': `${word.rotate}deg`, '--dy': `${word.lift}em` } as CSSProperties}
          >
            <span
              className={cx(styles['fPaper'], CUT_CLASS[word.style])}
              style={{ clipPath: word.clip }}
            >
              {set(word.text)}
            </span>
          </span>
        ))}
      </div>
      <div
        className={styles['fPhoto']}
        data-ornament=""
        // The frame says how big the picture is, so that dragging the card frames it as any other photograph.
        {...(photoUrl === null
          ? {}
          : halftone === null
            ? { 'data-halftone-pending': '' }
            : {
                'data-print-photo': '',
                'data-natural-width': halftone.natural.width,
                'data-natural-height': halftone.natural.height,
              })}
      >
        {photoUrl === null ? (
          <div className={styles['fMono']} style={{ fontSize: `${monogramSize(monogram)}cqw` }}>
            {monogram}
          </div>
        ) : (
          <svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" aria-hidden="true">
            <path className={styles['fDots']} d={dots} />
          </svg>
        )}
        <span className={cx(styles['fTape'], styles['fTapeA'])} />
        <span className={cx(styles['fTape'], styles['fTapeB'])} />
      </div>
      <div className={styles['fQr']} data-qr-plate="">
        {qr}
      </div>
      <div className={styles['fCol']}>
        <div className={styles['fMachWrap']}>
          <div className={styles['fMach']} style={{ clipPath: cut.band }}>
            {first === '' ? null : (
              <Text className={styles['fMachBox']}>
                <span className={styles['fHl']}>{set(first)}</span>
                {rest.map((part, index) => (
                  <span key={index}>
                    <br />
                    {set(part)}
                  </span>
                ))}
              </Text>
            )}
            {household !== undefined ? (
              <Household name={household} className={styles['fMachBox']} />
            ) : texts.table === null ? null : (
              <Text className={styles['fMachBox']}>{set(texts.table)}</Text>
            )}
            <Text className={cx(styles['fMachBox'], styles['fMachTag'])}>{set(texts.tagline)}</Text>
            <NewFallback
              joinCode={joinCode}
              address={address}
              className={cx(styles['fMachBox'], styles['fMachFallback'])}
            />
          </div>
        </div>
        {texts.note === null ? null : <Text className={styles['fNote']}>{set(texts.note)}</Text>}
      </div>
    </div>
  )
}
