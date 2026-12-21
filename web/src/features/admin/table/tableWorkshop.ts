import type { TableScreenObject } from '../../../lib/print/tableDesigns'

/**
 * The Table screen's rail (spec 52 §3): five entries, in the order the host meets them — what to
 * print, in which collection, with which content, in which colour, and the printing itself. Pure.
 */
export const TABLE_PANELS = ['object', 'collection', 'content', 'colour', 'print'] as const
export type TablePanel = (typeof TABLE_PANELS)[number]

export const DEFAULT_TABLE_PANEL: TablePanel = 'object'

export const isTablePanel = (value: unknown): value is TablePanel =>
  TABLE_PANELS.some((panel) => panel === value)

export const TABLE_PANEL_ID = 'table-panel'
export const tableTabId = (panel: TablePanel): string => `table-tab-${panel}`

/** The next entry for an arrow key, Home or End on the rail; `null` for any other key. */
export const tablePanelAfterKey = (current: TablePanel, key: string): TablePanel | null => {
  const index = TABLE_PANELS.indexOf(current)
  const last = TABLE_PANELS.length - 1
  switch (key) {
    case 'ArrowDown':
    case 'ArrowRight':
      return TABLE_PANELS[index === last ? 0 : index + 1] ?? null
    case 'ArrowUp':
    case 'ArrowLeft':
      return TABLE_PANELS[index === 0 ? last : index - 1] ?? null
    case 'Home':
      return TABLE_PANELS[0]
    case 'End':
      return TABLE_PANELS[last] ?? null
    default:
      return null
  }
}

/** Which roles read what: a moderator reads the challenges only, the replies and the menu are the host's. */
export const objectsFor = (canManage: boolean): readonly TableScreenObject[] =>
  canManage ? ['service', 'defis', 'cartes', 'menu', 'places'] : ['defis', 'cartes']

/** The object a moderator may be on: anything else falls back to the challenges. */
export const objectAllowed = (object: TableScreenObject, canManage: boolean): TableScreenObject =>
  objectsFor(canManage).includes(object) ? object : 'defis'

/**
 * The faces of the full service, in the order they come off the printer: portrait pages first, then
 * the landscape ones (the menu), so the paper is not turned back and forth.
 */
export const SERVICE_ORDER = ['defis', 'cartes', 'places', 'menu'] as const

/** A sheet turned landscape asks for the named page. */
export const LANDSCAPE_PAGE = 'print-landscape'
