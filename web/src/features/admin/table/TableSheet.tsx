import { useRef, type CSSProperties, type ReactNode } from 'react'
import { tableMarkOf } from '../../../lib/print/initialOf'
import { LocaleOverride } from '../../../lib/i18n/LocaleProvider'
import type { Locale } from '../../../lib/i18n/locale'
import type { DefisFace } from '../../../lib/print/tableDesigns'
import { useFitText } from '../print/useFitText'
import type { TableCollectionDesign } from './tableCollections'
import { columnsOf, faceMeasureOf, sheetSizeOf, type PagePlan } from './tableLayout'
import type { TablePerson } from './tablePeople'
import styles from './TableSheet.module.css'

/** What the faces are drawn from: the host's words and the people, already chosen. */
export interface TableContent {
  readonly title: string
  /** `Table 4`, or the text as written; `null` for none. */
  readonly tableLabel: string | null
  /** The mark of the table (`tableMarkOf`): its number, or an initial. */
  readonly tableMark: string
  readonly missions: readonly string[]
  readonly courses: readonly { readonly label: string; readonly dishes: readonly string[] }[]
  readonly people: readonly TablePerson[]
}

export interface TableSheetsProps {
  readonly design: TableCollectionDesign
  readonly content: TableContent
  readonly pages: readonly PagePlan[]
  readonly defisFormat: DefisFace
  readonly locale: Locale
  /** The drawn code: one element, rendered once for each face that has one. */
  readonly qr: () => ReactNode
  readonly accentHue: number
  /** The collection's colour as CSS (`#rrggbb`). */
  readonly colour: string
  /** Only the first face of the first page, drawn alone and big: the card view of the preview. */
  readonly single?: boolean
  /** Re-runs the text fitting when it changes: a short digest, never the lists themselves. */
  readonly fitKey: string
  /** Turns a table text into the words printed (`Table 4`), in the print language. */
  readonly tableLabelOf: (table: string) => string | null
}

/**
 * The sheets of one print: every page of the plan, one after the other, in the language of the
 * evening. Surface: the host's paper. Texts are fitted strictly (`useFitText`), once for all the
 * faces: the key says when to measure again.
 */
export function TableSheets({
  design,
  content,
  pages,
  defisFormat,
  locale,
  qr,
  accentHue,
  colour,
  single = false,
  fitKey,
  tableLabelOf,
}: TableSheetsProps) {
  const root = useRef<HTMLDivElement>(null)
  // The objects drawn are part of the key: two objects of one page each bring new faces to fit.
  const objects = [...new Set(pages.map((page) => page.object))].join('+')
  useFitText(
    root,
    `${fitKey}|${objects}|${single}|${defisFormat}|${locale}|${pages.length}|${colour}`,
  )
  const shown = single ? pages.slice(0, 1) : pages

  const face = (page: PagePlan, at: number): ReactNode => {
    const measure = faceMeasureOf(page.object, defisFormat)
    const index = page.from + (page.repeated ? 0 : at)
    switch (page.object) {
      case 'defis':
        return (
          <design.Defis
            measure={measure}
            qr={qr()}
            mark={content.tableMark}
            title={content.title}
            tableLabel={content.tableLabel}
            missions={content.missions}
          />
        )
      case 'cartes':
        return (
          <design.Carte
            measure={measure}
            qr={qr()}
            mark={content.tableMark}
            title={content.title}
            prompt={content.missions[index] ?? ''}
            tableLabel={content.tableLabel}
            number={index + 1}
            total={content.missions.length}
          />
        )
      case 'menu':
        return (
          <design.Menu
            measure={measure}
            qr={qr()}
            mark={content.tableMark}
            title={content.title}
            courses={content.courses}
          />
        )
      case 'places': {
        const person = content.people[index]
        if (person === undefined) return null
        const placeProps = {
          measure,
          qr: qr(),
          mark: tableMarkOf(person.table, content.title),
          person,
          tableLabel: tableLabelOf(person.table),
        }
        return (
          <div className={styles['tent']}>
            <div className={styles['tentTop']}>
              <design.PlaceFront {...placeProps} />
            </div>
            <div>
              <design.PlaceBack {...placeProps} />
            </div>
          </div>
        )
      }
    }
  }

  return (
    <div className={styles['stage']} ref={root}>
      <LocaleOverride locale={locale}>
        {shown.map((page, number) => {
          const sheet = single ? sheetOf(page, defisFormat) : sheetSizeOf(page.landscape)
          const cell = faceMeasureOf(page.object, defisFormat)
          const cellHeight = page.object === 'places' ? cell.heightMm * 2 : cell.heightMm
          const faces = single ? 1 : page.count
          return (
            <div
              key={`${page.object}-${page.from}-${number}`}
              className={styles['sheet']}
              data-sheet={page.object}
              data-landscape={page.landscape && !single ? '' : undefined}
              data-single={single ? '' : undefined}
              lang={locale}
              style={
                {
                  '--sheet-w': single ? cell.widthMm : sheet.width,
                  '--sheet-h': single ? cellHeight : sheet.height,
                  '--cell-w': cell.widthMm,
                  '--cell-h': cellHeight,
                  '--cols': single ? 1 : columnsOf(page.object, defisFormat, page.landscape),
                  '--accent-hue': String(accentHue),
                  '--pd-color': colour,
                } as CSSProperties
              }
            >
              {Array.from({ length: faces }, (_, at) => (
                <div key={at} className={styles['cell']}>
                  {face(page, at)}
                  {page.object === 'places' && !single ? <span className={styles['fold']} /> : null}
                </div>
              ))}
            </div>
          )
        })}
      </LocaleOverride>
    </div>
  )
}

const sheetOf = (page: PagePlan, defisFormat: DefisFace) => {
  const cell = faceMeasureOf(page.object, defisFormat)
  return { width: cell.widthMm, height: cell.heightMm }
}
