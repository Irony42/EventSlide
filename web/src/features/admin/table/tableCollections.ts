import type { ComponentType, ReactNode } from 'react'
import type { TableCollection } from '../../../lib/print/tableDesigns'
import type { TablePerson } from './tablePeople'

/** What a face of any collection is drawn from, and where: the sheet hands it over (spec 52 §6.1). */
export interface FaceMeasure {
  readonly widthMm: number
  readonly heightMm: number
  /** The QR's side as a share of the face's width. */
  readonly qrShare: number
  /** The text floor of the face, in `cqw`. */
  readonly floorCqw: number
}

export interface FaceCommon {
  readonly measure: FaceMeasure
  /** The drawn code (never a logo, level M): the face sizes the box around it. */
  readonly qr: ReactNode
  /** The table's mark for a monogram or a line number: 1 to 99, else an initial (`tableMarkOf`). */
  readonly mark: string
}

export interface DefisFaceProps extends FaceCommon {
  readonly title: string
  /** `Table 4`, or the text as written; `null` when there is none. */
  readonly tableLabel: string | null
  readonly missions: readonly string[]
}

export interface CarteFaceProps extends FaceCommon {
  /** The evening's name and the table, for a card that names them (the bill, the recipe). */
  readonly title: string
  readonly tableLabel: string | null
  readonly prompt: string
  /** 1-based. */
  readonly number: number
  readonly total: number
}

export interface MenuFaceProps extends FaceCommon {
  readonly title: string
  readonly courses: readonly { readonly label: string; readonly dishes: readonly string[] }[]
}

export interface PlaceFaceProps extends FaceCommon {
  readonly person: TablePerson
  /** `Table 4`, or the text as written; `null` when there is none. */
  readonly tableLabel: string | null
}

/**
 * A collection draws the four objects, five faces (a name card has two). To add one: write its
 * component file with these five and add one line to `TABLE_COLLECTION_DESIGNS`
 * (and the name to `TABLE_COLLECTIONS` in `lib/print/tableDesigns.ts`).
 */
export interface TableCollectionDesign {
  readonly Defis: ComponentType<DefisFaceProps>
  readonly Carte: ComponentType<CarteFaceProps>
  readonly Menu: ComponentType<MenuFaceProps>
  readonly PlaceFront: ComponentType<PlaceFaceProps>
  readonly PlaceBack: ComponentType<PlaceFaceProps>
}

export type TableCollectionRegistry = Readonly<Record<TableCollection, TableCollectionDesign>>
