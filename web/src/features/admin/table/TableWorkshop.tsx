import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { HostBreadcrumb } from '../../../app/HostBreadcrumb'
import { HostEventsLink } from '../../../app/HostEventsLink'
import { LoadFailure, Pending } from '../../../design-system/components/Async'
import { Button } from '../../../design-system/components/Button'
import { Notice } from '../../../design-system/components/Notice'
import { cx } from '../../../design-system/classNames'
import { canManageEvent } from '../../../lib/eventLifecycle'
import { parseLocale } from '../../../lib/i18n/locale'
import { useTranslations } from '../../../lib/i18n/useTranslations'
import { messageForCode } from '../../../lib/i18n/translations'
import {
  DEFAULT_DEFIS_FORMAT,
  DEFAULT_TABLE_COLLECTION,
  defisFaceOf,
  DEFAULT_TABLE_OBJECT,
  TABLE_COLLECTION_COLOURS,
  TABLE_TEXT_LIMITS,
  TABLE_OBJECTS,
  PLACES_PER_PRINT_MAX,
  tableObjectsWithSmallQr,
  type TableCollection,
  type TableObject,
  type TableScreenObject,
} from '../../../lib/print/tableDesigns'
import { translationsFor } from '../../../lib/i18n/localeTables'
import { useLocaleStatus } from '../../../lib/i18n/useLocaleStatus'
import { useApi } from '../../../lib/useApi'
import { useEvent } from '../hooks/useEventData'
import { useRevalidateWhenVisible } from '../hooks/useRevalidateWhenVisible'
import { SheetQr } from '../print/PrintSheet'
import { TableToolbar } from './TableToolbar'
import { TableRail } from './TableRail'
import { TableSheets, type TableContent } from './TableSheet'
import { ESSENTIEL } from './TableEssentiel'
import { BISTROT } from './TableBistrot'
import { LIGNE } from './TableLigne'
import { tableMarkOf } from '../../../lib/print/initialOf'
import { openPrintDialog } from '../../../lib/print/openPrintDialog'
import { MARCHE } from './TableMarche'
import { HOTEL } from './TableHotel'
import { JEUX } from './TableJeux'
import {
  ColourPanel,
  CollectionPanel,
  MissionsContent,
  ObjectPanel,
  PrintPanel,
  TableTextField,
} from './PanelBodies'
import { MenuEditor } from './MenuEditor'
import { PlacesPanel } from './PlacesPanel'
import type { TableCollectionRegistry } from './tableCollections'
import {
  LANDSCAPE_PAGE,
  objectAllowed,
  objectsFor,
  TABLE_PANEL_ID,
  tableTabId,
} from './tablePanels'
import type { TablePanel } from './tablePanels'
import { DEFAULT_TABLE_PANEL } from './tablePanels'
import {
  digestOf,
  listPeople,
  peopleToPrint,
  pruneSettings,
  type PeopleSettings,
  type TablePerson,
} from './tablePeople'
import {
  EVENT_COLOUR,
  peopleSettingsOf,
  readTablePreferences,
  withoutPeople,
  writeTablePreferences,
  type TablePreferences,
} from './tablePreferences'
import { faceMeasureOf, mixesOrientations, planPages, type PagePlan } from './tableLayout'
import { EMPTY_MENU_DRAFT, isMenuDirty, menuDraftOf, type MenuDraft } from './tableMenu'
import { useTableData } from './useTableData'
import { tooMuchTextOf, useClippedNotice } from './useClippedNotice'
import { useSettled } from './useSettled'
import { hueOfHex, availabilityOf } from '../print/printKit'
import { useIsPrinting } from '../print/useIsPrinting'
import { useMediaQuery } from '../print/useMediaQuery'
import { usePrintPageRule } from '../print/usePrintPageRule'
import { defaultViewOf, type PrintView } from '../print/printWorkshop'
import { totalModulesOf } from '../print/printKit'
import { clipText } from './clipText'
import printStyles from '../PrintKitPage.module.css'
import styles from './TableWorkshop.module.css'

/** The collections drawn so far; a later one is its component and one line here. */
const DESIGNS: TableCollectionRegistry = {
  essentiel: ESSENTIEL,
  bistrot: BISTROT,
  ligne: LIGNE,
  marche: MARCHE,
  hotel: HOTEL,
  jeux: JEUX,
}

/** A phone: the canvas is pinned on top, the rail is a bar at the bottom, the settings sit between. */
const PHONE = '(max-width: 47.99rem)'

/** Named pages (`page: print-landscape`): a browser without them prints the two orientations apart. */
const supportsNamedPages = (): boolean =>
  typeof CSS === 'undefined' || typeof CSS.supports !== 'function'
    ? true
    : CSS.supports('page', LANDSCAPE_PAGE)

/**
 * The Table screen of the printing page (spec 52): the photo challenges, the menu and the name
 * cards of an evening, to set on the tables with the evening's QR code. Same workshop as the
 * cards: a rail of five entries, a panel, a preview that never leaves the screen, and the
 * browser's own print dialog.
 *
 * Surface: the host and the co-organiser (everything); the moderator prints the challenges and
 * their cards only, and the replies and the menu are never asked for. The link and the code come
 * from the server (`joinUrl`); the screen reads the event, the challenges, the replies and the menu
 * again before it prints, and never marks the replies seen.
 */
export function TableWorkshop({ slug, nav }: { readonly slug: string; readonly nav: ReactNode }) {
  // Keyed by the event: its preferences are read once, when the screen mounts.
  return <EventTable key={slug} slug={slug} nav={nav} />
}

function EventTable({ slug, nav }: { readonly slug: string; readonly nav: ReactNode }) {
  const t = useTranslations()
  const api = useApi()
  const { data: event, loading, error, reload } = useEvent(slug)
  const [params] = useSearchParams()
  // A suspended client's replies, menu and invitation are refused: they are not asked for.
  const canManage = event !== null && canManageEvent(event.role) && event.suspended !== true
  const data = useTableData(slug, canManage)
  const { reload: reloadData } = data

  const [preferences, setPreferences] = useState<TablePreferences>(() => {
    const saved = readTablePreferences(slug)
    // The invitation editor's « Modifier » lands on the menu's content.
    return params.get('object') === 'menu' ? { ...saved, object: 'menu', panel: 'content' } : saved
  })
  const [view, setView] = useState<PrintView>(() => defaultViewOf('design'))
  const [draft, setDraft] = useState<MenuDraft | null>(null)
  const [subset, setSubset] = useState<'portrait' | 'landscape' | null>(null)
  const phone = useMediaQuery(PHONE)
  const printing = useIsPrinting()
  const printWanted = useRef(false)
  const preview = useRef<HTMLElement>(null)
  const printCopy = useRef<HTMLDivElement>(null)
  const [totalModules, setTotalModules] = useState<number | null>(null)

  usePrintPageRule()
  const revalidate = useCallback(() => {
    reload()
    reloadData()
  }, [reload, reloadData])
  useRevalidateWhenVisible(revalidate)

  const update = useCallback(
    (patch: Partial<TablePreferences>) => {
      const next = { ...preferences, ...patch }
      setPreferences(next)
      writeTablePreferences(slug, next)
    },
    [preferences, slug],
  )

  // The menu: the draft starts as the saved one, once it has been read.
  const savedMenu = data.menu.data
  // Until the host edits, the draft is the saved menu itself.
  const menuDraft = draft ?? (savedMenu === null ? EMPTY_MENU_DRAFT : menuDraftOf(savedMenu))
  const menuDirty = savedMenu !== null && isMenuDirty(savedMenu, menuDraft)

  const replies = data.replies.data
  // What no longer means anything is forgotten as the replies arrive (a position that is gone); the
  // record is cleaned the next time the host changes a setting.
  const stored = useMemo(() => peopleSettingsOf(preferences), [preferences])
  const settings: PeopleSettings = useMemo(
    () => (replies === null ? stored : pruneSettings(stored, replies.rsvps)),
    [stored, replies],
  )
  const setSettings = (next: PeopleSettings) => update({ people: next })
  const mealOptions = useMemo(
    () =>
      replies !== null && replies.rsvpForm.form.meals.enabled
        ? replies.rsvpForm.form.meals.options
        : [],
    [replies],
  )
  const listed = useMemo(
    () => (replies === null ? [] : listPeople(replies.rsvps, mealOptions)),
    [replies, mealOptions],
  )

  // The print waits for the reload it asked for, and never happens when it failed.
  useEffect(() => {
    if (!printWanted.current || loading || data.loading) return
    printWanted.current = false
    // Stale data on paper is worse than none: a reload that failed prints nothing.
    if (error !== null || data.missions.error !== null) return
    if (data.replies.error !== null || data.menu.error !== null) return
    if (event !== null && event.status === 'draft' && canManageEvent(event.role)) {
      api.acknowledgePreparation(slug, 'print').catch(() => undefined)
    }
    window.setTimeout(openPrintDialog, 50)
  }, [
    loading,
    data.loading,
    error,
    data.missions.error,
    data.replies.error,
    data.menu.error,
    event,
    api,
    slug,
  ])

  const missionPrompts = useMemo(
    () =>
      (data.missions.data ?? [])
        .slice(0, TABLE_TEXT_LIMITS.missions)
        .map((mission) => clipText(mission.prompt, TABLE_TEXT_LIMITS.mission)),
    [data.missions.data],
  )

  const object: TableScreenObject = objectAllowed(
    preferences.object ?? DEFAULT_TABLE_OBJECT,
    canManage,
  )
  const collection = preferences.collection ?? DEFAULT_TABLE_COLLECTION
  const panel: TablePanel = preferences.panel ?? DEFAULT_TABLE_PANEL
  const chosenFormat = preferences.defisFormat ?? DEFAULT_DEFIS_FORMAT
  // A collection may draw its challenges on an object of its own (door hanger, goose board).
  const defisFormat = defisFaceOf(collection, chosenFormat)
  const tableText = preferences.table ?? ''

  const language = preferences.language ?? parseLocale(event?.settings.wallLanguage) ?? 'fr'
  // The words this screen writes itself on the paper. French until the print language's table is in
  // memory; `useLocaleStatus` renders again when it is, and `printKit` is then another object: what
  // is computed from it depends on it, never on `language`, which does not change when the table lands.
  useLocaleStatus(language)
  const printKit = translationsFor(language).printKit
  const eventHue = event?.settings.theme.accentHue ?? 305
  const eventColour = `oklch(58% 0.14 ${eventHue})`
  const designColour = TABLE_COLLECTION_COLOURS[collection]
  const chosen = preferences.colour ?? null
  const colour = chosen === null ? designColour : chosen === EVENT_COLOUR ? eventColour : chosen
  const accentHue =
    chosen === null
      ? (hueOfHex(designColour) ?? eventHue)
      : chosen === EVENT_COLOUR
        ? eventHue
        : (hueOfHex(chosen) ?? eventHue)

  const allowed: readonly TableObject[] = canManage ? TABLE_OBJECTS : ['defis', 'cartes']
  const eventName = event === null ? '' : clipText(event.name, TABLE_TEXT_LIMITS.title)
  const tableLabelOf = useCallback(
    (table: string): string | null => {
      const text = table.trim()
      if (text === '') return null
      return /^\d{1,2}$/.test(text) ? printKit.table(text) : text
    },
    [printKit],
  )

  const everyone = useMemo(
    () => peopleToPrint(listed, settings, tableText),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [listed, preferences.people, tableText],
  )
  const batchFrom =
    preferences.batchFrom !== undefined && preferences.batchFrom <= everyone.length
      ? preferences.batchFrom
      : 1
  const people = useMemo(
    () => everyone.slice(batchFrom - 1, batchFrom - 1 + PLACES_PER_PRINT_MAX),
    [everyone, batchFrom],
  )

  // Nobody has said yes yet: the screen shows an example place card, never printed, so the
  // preview is not an empty canvas (the paper keeps the real list, and printing stays off).
  const exampleSeat = people.length === 0 && replies !== null && data.replies.error === null
  const screenPeople = useMemo((): readonly TablePerson[] => {
    if (!exampleSeat) return people
    const { first, last } = printKit.tableKit.examplePerson
    const name = settings.nameForm === 'full' ? `${first} ${last}` : first
    return [{ key: 'example', name, first, meal: null, table: tableText, ofGuest: null }]
  }, [exampleSeat, people, printKit, settings.nameForm, tableText])

  const exampleOnly = missionPrompts.length === 0
  const courses = useMemo(() => (savedMenu === null ? [] : savedMenu.courses), [savedMenu])
  const content = (
    missions: readonly string[],
    who: readonly TablePerson[] = people,
  ): TableContent => ({
    title: eventName,
    tableLabel: tableLabelOf(tableText),
    tableMark: tableMarkOf(tableText, eventName),
    missions,
    courses,
    people: who,
  })
  const screenContent = useMemo(
    () => content(exampleOnly ? [printKit.tableKit.exampleMission] : missionPrompts, screenPeople),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [eventName, tableText, missionPrompts, courses, screenPeople, exampleOnly, printKit],
  )
  const printContent = useMemo(
    () => content(missionPrompts),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [eventName, tableText, missionPrompts, courses, people, printKit],
  )

  const counts = { missions: missionPrompts.length, people: people.length, defisFormat }
  const fullPlan = useMemo(
    () =>
      planPages(object, counts, allowed).filter(
        // A sheet of challenges with no challenge is a heading and a code: nothing to set on a table.
        (page) => page.object !== 'defis' || missionPrompts.length > 0,
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [object, missionPrompts.length, people.length, defisFormat, canManage],
  )
  const loadError = error ?? data.missions.error ?? data.replies.error ?? data.menu.error
  // On screen only a few cards are laid out; the ones most likely to be cut are the longest names.
  const measuredContent = useMemo(
    () => ({
      ...screenContent,
      people: [...screenPeople]
        .sort((a, b) => b.name.length + b.first.length - (a.name.length + a.first.length))
        .slice(0, 6),
    }),
    [screenContent, screenPeople],
  )
  const named = supportsNamedPages()
  const split = !named && mixesOrientations(fullPlan)
  const paperPlan: readonly PagePlan[] =
    split && subset !== null
      ? fullPlan.filter((page) => (subset === 'landscape') === page.landscape)
      : fullPlan
  // The screen builds the first sheet of the name cards, the paper all of them.
  const screenPlan = useMemo(
    () =>
      planPages(
        object,
        {
          missions: Math.max(1, missionPrompts.length),
          people: Math.min(screenPeople.length, 6),
          defisFormat,
        },
        allowed,
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [object, missionPrompts.length, screenPeople.length, defisFormat, canManage],
  )
  const measuredPlan = printing ? paperPlan : screenPlan

  const design = DESIGNS[collection]
  const settledContent = useSettled(screenContent, 300)
  const fitKey = (c: TableContent): string =>
    `${collection}|${c.title}|${c.tableLabel ?? ''}|${JSON.stringify(c.missions)}|${JSON.stringify(c.courses)}|${digestOf(c.people)}`

  // The module count of the rendered code, quiet zone included: the long-link notice reads it.
  const joinUrl = event?.joinUrl ?? ''
  useEffect(() => {
    setTotalModules(totalModulesOf(preview.current?.querySelector('svg') ?? null))
  }, [joinUrl, object, collection, screenPeople.length > 0])
  const smallQr = useMemo(() => {
    if (totalModules === null) return []
    const small = tableObjectsWithSmallQr(totalModules, defisFormat)
    return object === 'service'
      ? small.filter((each) => allowed.includes(each))
      : small.filter((each) => each === object)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [totalModules, defisFormat, object, canManage])

  const clipped = useClippedNotice(
    printCopy,
    `${object}|${fitKey(printContent)}|${measuredPlan.length}|${defisFormat}|${exampleSeat ? (screenPeople[0]?.name ?? '') : ''}`,
  )

  if (event === null && loading) return <Pending label={t.admin.eventLoading} />
  if (event === null) {
    return (
      <div className={printStyles['page']}>
        <HostBreadcrumb slug={slug} page="print" eventName={null} />
        <div className={printStyles['screenOnly']}>{nav}</div>
        <LoadFailure
          message={error ?? t.errors.unknown}
          onRetry={reload}
          as="h1"
          secondaryAction={<HostEventsLink />}
        />
      </div>
    )
  }

  const availability = availabilityOf(event.status)
  const qr = () => <SheetQr eventName={event.name} joinUrl={event.joinUrl} logoUrl={null} />
  const nothingToPrint = paperPlan.length === 0

  const handlePrint = (which: 'portrait' | 'landscape' | null) => {
    setSubset(which)
    printWanted.current = true
    reload()
    reloadData()
  }
  const choosePanel = (next: TablePanel) => {
    if ((next === 'print') !== (panel === 'print')) setView(next === 'print' ? 'sheet' : 'card')
    update({ panel: next })
  }

  const sheetsProps = {
    design,
    defisFormat,
    locale: language,
    qr,
    accentHue,
    colour,
    tableLabelOf,
  }

  // Each collection's thumbnail is drawn in that collection, on its own challenge object and,
  // unless the host chose a colour, in its own ink: the host sees it before choosing it.
  const thumbnail = (each: TableCollection): ReactNode => {
    const eachFormat = defisFaceOf(each, chosenFormat)
    const first = planPages(
      object,
      {
        missions: Math.max(1, missionPrompts.length),
        people: Math.min(screenPeople.length, 6),
        defisFormat: eachFormat,
      },
      allowed,
    )[0]
    if (first === undefined) return null
    const eachColour = chosen === null ? TABLE_COLLECTION_COLOURS[each] : colour
    const eachHue =
      chosen === null ? (hueOfHex(TABLE_COLLECTION_COLOURS[each]) ?? eventHue) : accentHue
    return (
      <TableSheets
        {...sheetsProps}
        design={DESIGNS[each]}
        defisFormat={eachFormat}
        colour={eachColour}
        accentHue={eachHue}
        content={settledContent}
        pages={[first]}
        single
        fitKey={`thumb|${each}|${fitKey(settledContent)}`}
      />
    )
  }

  const objectsOnScreen = objectsFor(canManage)
  const panelBody: Record<TablePanel, ReactNode> = {
    object: (
      <ObjectPanel
        objects={objectsOnScreen}
        value={object}
        onChange={(next) => update({ object: next })}
      />
    ),
    collection: (
      <CollectionPanel
        value={collection}
        onChange={(next) => update({ collection: next })}
        thumbnail={thumbnail}
      />
    ),
    content: (
      <>
        {!canManage ? (
          <Notice tone="neutral" role="status" variant="boxed">
            {t.admin.tableModeratorNote}
          </Notice>
        ) : null}
        {object === 'menu' ? (
          data.menu.error !== null ? (
            <Notice tone="danger" role="alert" variant="boxed">
              {t.admin.tableMenuLoadFailed} {data.menu.error}
            </Notice>
          ) : savedMenu === null ? (
            <Pending label={t.admin.tableMenuLead} />
          ) : (
            <>
              <MenuEditor
                slug={slug}
                saved={savedMenu}
                draft={menuDraft}
                onDraft={setDraft}
                onSaved={data.menu.replace}
                formMeals={mealOptions}
                inviteEnabled={data.inviteEnabled}
              />
              <TableTextField table={tableText} onTable={(table) => update({ table })} />
            </>
          )
        ) : object === 'places' ? (
          <>
            <PlacesPanel
              canManage={canManage}
              pending={data.replies.loading && replies === null}
              error={data.replies.error}
              erased={replies?.rsvpForm.erasedAt != null}
              listed={listed}
              settings={settings}
              onSettings={setSettings}
              hasMeals={mealOptions.length > 0}
              onClear={() => {
                const cleared = withoutPeople(preferences)
                setPreferences(cleared)
                writeTablePreferences(slug, cleared)
              }}
            />
            <TableTextField table={tableText} onTable={(table) => update({ table })} />
          </>
        ) : (
          <MissionsContent
            slug={slug}
            canManage={canManage}
            missions={missionPrompts}
            table={tableText}
            onTable={(table) => update({ table })}
          />
        )}
        {object === 'service' && canManage ? (
          <p className={styles['help']}>{t.admin.tableObjectHints.service}</p>
        ) : null}
      </>
    ),
    colour: (
      <ColourPanel
        colour={chosen}
        onColour={(next) => {
          const { colour: _dropped, ...rest } = preferences
          const kept = next === null ? rest : { ...rest, colour: next }
          setPreferences(kept)
          writeTablePreferences(slug, kept)
        }}
        designColour={designColour}
        eventColour={eventColour}
      />
    ),
    print: (
      <PrintPanel
        object={object}
        defisFormat={chosenFormat}
        fixedFace={defisFormat === 'door' || defisFormat === 'board' ? defisFormat : null}
        onDefisFormat={(next) => update({ defisFormat: next })}
        missionCount={missionPrompts.length}
        peopleCount={everyone.length}
        batchFrom={batchFrom}
        onBatch={(from) => update({ batchFrom: from })}
        summary={{
          objectName: t.admin.tableObjectNames[object],
          collectionName: t.admin.tableCollectionNames[collection],
          sheets: fullPlan.length,
        }}
        language={language}
        notices={null}
      />
    ),
  }

  const previewItems: readonly PagePlan[] =
    object === 'service'
      ? allowed
          .map((each) => screenPlan.find((page) => page.object === each))
          .filter((page): page is PagePlan => page !== undefined)
      : screenPlan.slice(0, 1)
  const single = view === 'card'
  const sizeOf = (page: PagePlan) => {
    const face = faceMeasureOf(page.object, defisFormat)
    const height = page.object === 'places' ? face.heightMm * 2 : face.heightMm
    if (single) return { width: face.widthMm, height }
    return page.landscape ? { width: 297, height: 210 } : { width: 210, height: 297 }
  }
  const sheetsFor = (pages: readonly PagePlan[]) => (
    <TableSheets
      {...sheetsProps}
      content={screenContent}
      pages={pages}
      single={single}
      fitKey={`screen|${fitKey(screenContent)}`}
    />
  )

  return (
    <div className={printStyles['page']}>
      <div className={printStyles['screenOnly']}>
        <HostBreadcrumb slug={slug} page="print" eventName={event.name} />
      </div>
      <div className={printStyles['head']}>
        <h1 className={printStyles['title']}>{t.admin.printNavTable}</h1>
        {availability === 'unavailable' ? null : (
          <p className={printStyles['intro']}>{t.admin.tableKitIntro}</p>
        )}
        {nav}
      </div>

      {availability === 'unavailable' || event.suspended === true ? (
        <div className={printStyles['screenOnly']}>
          <Notice tone="warning" role="status" variant="boxed">
            {event.suspended === true
              ? messageForCode('client.suspended', t)
              : t.admin.printKitArchived}
          </Notice>
          <Link className={printStyles['back']} to={`/admin/events/${slug}`}>
            {t.admin.printKitBack}
          </Link>
        </div>
      ) : (
        <div className={printStyles['workspace']}>
          <div className={printStyles['rail']}>
            <TableRail active={panel} onChange={choosePanel} />
          </div>

          <div
            role="tabpanel"
            id={TABLE_PANEL_ID}
            aria-labelledby={tableTabId(panel)}
            className={printStyles['panel']}
          >
            <div className={printStyles['panelBody']}>{panelBody[panel]}</div>
          </div>

          <div className={printStyles['notices']}>
            {availability === 'closed' ? (
              <Notice tone="warning" role="status" variant="boxed" className={printStyles['slim']}>
                {t.admin.printKitClosed}
              </Notice>
            ) : null}
            {availability === 'draft' ? (
              <Notice tone="neutral" role="status" variant="boxed" className={printStyles['slim']}>
                {t.admin.printKitDraft}
              </Notice>
            ) : null}
            {exampleSeat &&
            allowed.includes('places') &&
            (object === 'places' || object === 'service') ? (
              <Notice tone="neutral" role="status" variant="boxed" className={printStyles['slim']}>
                {t.admin.tablePlacesExampleNote}{' '}
                <Button size="sm" onClick={() => choosePanel('content')}>
                  {t.admin.tablePlacesAdd}
                </Button>
              </Notice>
            ) : null}
            {menuDirty ? (
              <Notice tone="warning" role="status" variant="boxed" className={printStyles['slim']}>
                {t.admin.tableMenuSaveFirst}
              </Notice>
            ) : null}
            {clipped ? (
              <Notice tone="warning" role="status" variant="boxed" className={printStyles['slim']}>
                {tooMuchTextOf(
                  { withA5: t.admin.tableTooMuchText, alone: t.admin.tableTooMuchTextFixed },
                  defisFormat,
                )}
              </Notice>
            ) : null}
            {smallQr.length > 0 ? (
              <Notice tone="warning" role="status" variant="boxed" className={printStyles['slim']}>
                {t.admin.printKitLongLink}
              </Notice>
            ) : null}
            {split ? (
              <Notice tone="neutral" role="status" variant="boxed" className={printStyles['slim']}>
                {t.admin.tableSplitNotice}{' '}
                <Button size="sm" onClick={() => handlePrint('portrait')} disabled={menuDirty}>
                  {t.admin.tableSplitPortrait}
                </Button>{' '}
                <Button size="sm" onClick={() => handlePrint('landscape')} disabled={menuDirty}>
                  {t.admin.tableSplitLandscape}
                </Button>
              </Notice>
            ) : null}
            {loadError !== null ? (
              <Notice tone="danger" role="alert" variant="boxed" className={printStyles['slim']}>
                {loadError}{' '}
                <Button size="sm" onClick={revalidate} disabled={loading}>
                  {t.app.retry}
                </Button>
              </Notice>
            ) : null}
          </div>

          <div className={printStyles['canvas']} data-view={view}>
            <TableToolbar
              phone={phone}
              language={language}
              onLanguage={(next) => update({ language: next })}
              view={view}
              onView={setView}
              printLabel={
                loading || data.loading ? t.admin.printKitPrinting : t.admin.printKitPrint
              }
              printDisabled={loading || data.loading || menuDirty || nothingToPrint}
              onPrint={() => handlePrint(split ? 'portrait' : null)}
              label={t.admin.printToolbarLabel}
            />

            <section
              ref={preview}
              className={cx(printStyles['fit'], printStyles['preview'])}
              aria-label={t.admin.tableObjectPreview}
              data-print="off"
            >
              {object === 'service' ? (
                <div
                  className={styles['gallery']}
                  tabIndex={0}
                  role="group"
                  aria-label={t.admin.tableObjectNames.service}
                >
                  {previewItems.map((page) => (
                    <figure key={page.object} className={styles['figure']}>
                      {sheetsFor([page])}
                      <figcaption>{t.admin.tableObjectNames[page.object]}</figcaption>
                    </figure>
                  ))}
                </div>
              ) : (
                previewItems.map((page) => {
                  const size = sizeOf(page)
                  return (
                    <div
                      key={page.object}
                      className={styles['frame']}
                      style={{ '--fw': size.width, '--fh': size.height } as React.CSSProperties}
                    >
                      {exampleOnly && (page.object === 'defis' || page.object === 'cartes') ? (
                        <span className={styles['exampleTag']}>{t.admin.tableMissionsExample}</span>
                      ) : null}
                      {sheetsFor([page])}
                    </div>
                  )
                })
              )}
            </section>

            {/* The paper: every page, laid out (the text fitting measures it) but invisible on screen. */}
            <div
              ref={printCopy}
              className={cx(printStyles['printCopy'], printStyles['preview'])}
              data-print="sheet"
            >
              <TableSheets
                {...sheetsProps}
                content={printing ? printContent : measuredContent}
                pages={measuredPlan}
                fitKey={`paper|${fitKey(printing ? printContent : measuredContent)}|${printing}`}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
