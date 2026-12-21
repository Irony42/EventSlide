import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Field } from '../../../design-system/components/Field'
import { Notice } from '../../../design-system/components/Notice'
import { TextInput } from '../../../design-system/components/TextInput'
import { cx } from '../../../design-system/classNames'
import { LOCALE_NAMES, type Locale } from '../../../lib/i18n/locale'
import { useTranslations } from '../../../lib/i18n/useTranslations'
import { PRINT_SWATCHES, PRINT_SWATCH_IDS } from '../../../lib/print/printColours'
import {
  DEFIS_A5_SUGGESTED_ABOVE,
  DEFIS_FORMATS,
  TABLE_COLLECTIONS,
  TABLE_TEXT_LIMITS,
  placeBatchesOf,
  type DefisFormat,
  type TableCollection,
  type TableScreenObject,
} from '../../../lib/print/tableDesigns'
import { isHexColour } from '../print/printKit'
import { EVENT_COLOUR } from './tablePreferences'
import colourStyles from '../print/PrintCardControls.module.css'
import styles from './TableWorkshop.module.css'

/** « Objet »: what to print. */
export function ObjectPanel({
  objects,
  value,
  onChange,
}: {
  readonly objects: readonly TableScreenObject[]
  readonly value: TableScreenObject
  readonly onChange: (object: TableScreenObject) => void
}) {
  const t = useTranslations()
  return (
    <fieldset className={styles['group']}>
      <legend className={styles['legend']}>{t.admin.tablePanelObject}</legend>
      {objects.map((object) => (
        <label key={object} className={styles['choice']}>
          <input
            type="radio"
            name="table-object"
            checked={value === object}
            onChange={() => onChange(object)}
          />
          <span>
            <span className={styles['choiceName']}>{t.admin.tableObjectNames[object]}</span>
            <span className={styles['choiceHint']}>{t.admin.tableObjectHints[object]}</span>
          </span>
        </label>
      ))}
    </fieldset>
  )
}

/** « Collection »: each with a thumbnail of the chosen object, drawn by the page. */
export function CollectionPanel({
  value,
  onChange,
  thumbnail,
}: {
  readonly value: TableCollection
  readonly onChange: (collection: TableCollection) => void
  readonly thumbnail: (collection: TableCollection) => ReactNode
}) {
  const t = useTranslations()
  return (
    <>
      <p className={styles['help']}>{t.admin.tableCollectionLead}</p>
      {TABLE_COLLECTIONS.map((collection) => (
        <button
          key={collection}
          type="button"
          className={styles['collection']}
          aria-pressed={value === collection}
          aria-label={t.admin.tableCollectionPreview(t.admin.tableCollectionNames[collection])}
          onClick={() => onChange(collection)}
        >
          <span className={styles['thumb']}>{thumbnail(collection)}</span>
          <span>
            <span className={styles['choiceName']}>{t.admin.tableCollectionNames[collection]}</span>
            <span className={styles['choiceHint']}>{t.admin.tableCollectionHints[collection]}</span>
          </span>
        </button>
      ))}
    </>
  )
}

/** The table's own text, and the challenges as the guests will see them. */
export function MissionsContent({
  slug,
  canManage,
  missions,
  table,
  onTable,
}: {
  readonly slug: string
  readonly canManage: boolean
  /** The host's challenges; empty shows the example. */
  readonly missions: readonly string[]
  readonly table: string
  readonly onTable: (table: string) => void
}) {
  const t = useTranslations()
  return (
    <>
      <p className={styles['help']}>{t.admin.tableMissionsLead}</p>
      {missions.length === 0 ? (
        <Notice tone="neutral" role="status" variant="boxed">
          {t.admin.tableMissionsNone} {t.admin.tableMissionsExampleNote}
        </Notice>
      ) : (
        <>
          <p className={styles['legend']}>{t.admin.tableMissionsCount(missions.length)}</p>
          <ol className={styles['missions']}>
            {missions.map((mission, index) => (
              <li key={index}>{mission}</li>
            ))}
          </ol>
        </>
      )}
      {canManage ? (
        <Link className={styles['link']} to={`/admin/events/${slug}/missions`}>
          {t.admin.tableMissionsEdit}
        </Link>
      ) : null}
      <TableTextField table={table} onTable={onTable} />
    </>
  )
}

export function TableTextField({
  table,
  onTable,
}: {
  readonly table: string
  readonly onTable: (table: string) => void
}) {
  const t = useTranslations()
  return (
    <Field label={t.admin.tableTableLabel} hint={t.admin.tableTableHint}>
      {(control) => (
        <TextInput
          {...control}
          value={table}
          maxLength={TABLE_TEXT_LIMITS.table}
          onChange={(event) => onTable(event.target.value)}
        />
      )}
    </Field>
  )
}

/** « Couleur »: the collection's own, the evening's, the workshop's swatches or a free pick. */
export function ColourPanel({
  colour,
  onColour,
  designColour,
  eventColour,
}: {
  /** `#rrggbb`, `event`, or `null` for the collection's own. */
  readonly colour: string | null
  readonly onColour: (colour: string | null) => void
  readonly designColour: string
  readonly eventColour: string
}) {
  const t = useTranslations()
  const custom =
    colour !== null &&
    colour !== EVENT_COLOUR &&
    !Object.values<string>(PRINT_SWATCHES).includes(colour)
  const name = 'table-colour'
  return (
    <fieldset className={colourStyles['group']}>
      <legend className={colourStyles['legend']}>{t.admin.printKitColour}</legend>
      <div className={colourStyles['swatches']}>
        <label className={colourStyles['swatch']} title={t.admin.tableCollectionColour}>
          <input
            type="radio"
            name={name}
            checked={colour === null}
            onChange={() => onColour(null)}
            aria-label={t.admin.tableCollectionColour}
          />
          <span className={colourStyles['dot']} style={{ background: designColour }} />
        </label>
        <label className={colourStyles['swatch']} title={t.admin.printKitColourEvent}>
          <input
            type="radio"
            name={name}
            checked={colour === EVENT_COLOUR}
            onChange={() => onColour(EVENT_COLOUR)}
            aria-label={t.admin.printKitColourEvent}
          />
          <span className={colourStyles['dot']} style={{ background: eventColour }} />
        </label>
        {PRINT_SWATCH_IDS.map((id) => (
          <label key={id} className={colourStyles['swatch']} title={t.admin.printSwatchNames[id]}>
            <input
              type="radio"
              name={name}
              checked={colour === PRINT_SWATCHES[id]}
              onChange={() => onColour(PRINT_SWATCHES[id])}
              aria-label={t.admin.printSwatchNames[id]}
            />
            <span className={colourStyles['dot']} style={{ background: PRINT_SWATCHES[id] }} />
          </label>
        ))}
        <label
          className={cx(
            colourStyles['swatch'],
            colourStyles['customSwatch'],
            custom && colourStyles['customOn'],
          )}
          title={t.admin.printKitColourCustom}
        >
          <input
            type="color"
            value={custom && colour !== null ? colour : PRINT_SWATCHES.coral}
            aria-label={t.admin.printKitColourCustom}
            onChange={(event) => {
              if (isHexColour(event.target.value)) onColour(event.target.value.toLowerCase())
            }}
          />
        </label>
      </div>
    </fieldset>
  )
}

/** « Impression »: the format of the challenges, the batch of name cards, and what will print. */
export function PrintPanel({
  object,
  defisFormat,
  fixedFace,
  onDefisFormat,
  missionCount,
  peopleCount,
  batchFrom,
  onBatch,
  summary,
  language,
  notices,
}: {
  readonly object: TableScreenObject
  readonly defisFormat: DefisFormat
  /** The collection draws the challenges on an object of its own: the A6 / A5 choice is moot. */
  readonly fixedFace: 'door' | 'board' | null
  readonly onDefisFormat: (format: DefisFormat) => void
  readonly missionCount: number
  readonly peopleCount: number
  readonly batchFrom: number
  readonly onBatch: (from: number) => void
  readonly summary: {
    readonly objectName: string
    readonly collectionName: string
    readonly sheets: number
  }
  readonly language: Locale
  readonly notices: ReactNode
}) {
  const t = useTranslations()
  const batches = placeBatchesOf(peopleCount)
  const formatLabels: Readonly<Record<DefisFormat, string>> = {
    a6: t.admin.tableDefisA6,
    a5: t.admin.tableDefisA5,
  }
  return (
    <>
      <p className={styles['help']}>{t.admin.tablePrintLead}</p>
      {(object === 'service' || object === 'defis') && fixedFace !== null ? (
        <>
          <p className={styles['help']}>
            {fixedFace === 'door' ? t.admin.tableDefisFixedDoor : t.admin.tableDefisFixedBoard}
          </p>
          {fixedFace === 'board' ? (
            <p className={styles['help']}>{t.admin.tableBoardReminder}</p>
          ) : null}
        </>
      ) : null}
      {(object === 'service' || object === 'defis') && fixedFace === null ? (
        <fieldset className={styles['group']}>
          <legend className={styles['legend']}>{t.admin.tableDefisFormat}</legend>
          {DEFIS_FORMATS.map((format) => (
            <label key={format} className={styles['choice']}>
              <input
                type="radio"
                name="table-defis-format"
                checked={defisFormat === format}
                onChange={() => onDefisFormat(format)}
              />
              {formatLabels[format]}
            </label>
          ))}
          {defisFormat === 'a6' && missionCount > DEFIS_A5_SUGGESTED_ABOVE ? (
            <p className={styles['help']}>{t.admin.tableDefisSuggestA5}</p>
          ) : null}
        </fieldset>
      ) : null}
      {(object === 'service' || object === 'places') && batches.length > 1 ? (
        <fieldset className={styles['group']}>
          <legend className={styles['legend']}>{t.admin.tablePlacesBatch}</legend>
          <p className={styles['help']}>{t.admin.tablePlacesBatchHint}</p>
          {batches.map((batch) => (
            <label key={batch.from} className={styles['choice']}>
              <input
                type="radio"
                name="table-places-batch"
                checked={batchFrom === batch.from}
                onChange={() => onBatch(batch.from)}
              />
              {t.admin.tablePlacesBatchRange(batch.from, batch.to)}
            </label>
          ))}
        </fieldset>
      ) : null}
      <dl className={styles['summary']}>
        <dt>{t.admin.tableSummaryObject}</dt>
        <dd>{summary.objectName}</dd>
        <dt>{t.admin.tableSummaryCollection}</dt>
        <dd>{summary.collectionName}</dd>
        <dt>{t.admin.tableSummaryLanguage}</dt>
        <dd>{LOCALE_NAMES[language]}</dd>
        <dt>{t.admin.tableSummarySheets}</dt>
        <dd>{t.admin.tableSheetsCount(summary.sheets)}</dd>
      </dl>
      {notices}
    </>
  )
}
