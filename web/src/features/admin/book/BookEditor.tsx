import {
  Fragment,
  useCallback,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { LoadFailure, Pending } from '../../../design-system/components/Async'
import { Button } from '../../../design-system/components/Button'
import { ConfirmDialog } from '../../../design-system/components/ConfirmDialog'
import { IconButton } from '../../../design-system/components/IconButton'
import { Notice } from '../../../design-system/components/Notice'
import type { ToastOptions } from '../../../design-system/components/toastContext'
import { useToast } from '../../../design-system/components/useToast'
import { cx } from '../../../design-system/classNames'
import type { AlbumBookDto, BookEdit, BookPreviewDto, BookProofItemDto } from '../../../lib/api/dto'
import { formatDateTime, formatWhen } from '../../../lib/format'
import { useLocale, useTranslations } from '../../../lib/i18n/useTranslations'
import { useValidateBookDraft } from '../hooks/useAlbumBook'
import { BookBigView } from './BookBigView'
import { BookCropDialog } from './BookCropDialog'
import { BookDraftPdf } from './BookDraftPdf'
import { BookDraftSettings, choicesOfDraft } from './BookDraftSettings'
import { BookFiles } from './BookFiles'
import { BookFullscreen } from './BookFullscreen'
import { EnterIcon } from './BookFsIcons'
import { BookInspector } from './BookInspector'
import { RedoIcon, UndoIcon } from './BookHistoryIcons'
import type { BookLimits } from './bookOptions'
import { BookOutdatedNote } from './BookOutdatedNote'
import { outdatedReasons, settingsAsMade } from './bookOutdated'
import type { PageEdit } from './BookPageEdit'
import { BookPhoneScreen, type BookPhoneSheet } from './BookPhoneScreen'
import { BookPhotoSheet, type BookPhotoSheetProps } from './BookPhotoSheet'
import { phoneTabs } from './bookPhoneTabs'
import { useBookPhone } from './useBookPhone'
import { BookProof, type BookProofProps, type ProofFix } from './BookProof'
import { BookPhoneCard } from './BookPhoneCard'
import { BookStatusLine } from './BookStatusLine'
import { BookTexts } from './BookTexts'
import { BookTray } from './BookTray'
import { BookValidateDialog } from './BookValidateDialog'
import { BookViewer } from './BookViewer'
import { BookMoreMenu } from './BookMoreMenu'
import type { BookSettingGroupId } from './BookSettings'
import { findTarget, type OpenTarget } from './bookOpenTarget'
import type { BookChoices } from './bookOptions'
import { CloseIcon } from '../../../design-system/components/CloseIcon'
import {
  faceOfPageId,
  faceOfText,
  marksOf,
  openPoints,
  placeOf,
  resizedLayout,
} from './bookEditorModel'
import { useBookDraft } from './useBookDraft'
import { withUnsaved } from './bookUnsaved'
import { followReveal, revealPage } from './bookReveal'
import { useKeyboardInset } from './useKeyboardInset'
import { useKeptFocus } from './useKeptFocus'
import styles from './BookEditor.module.css'

type Mode = 'replace' | 'move' | null

export interface BookEditorProps {
  readonly slug: string
  readonly book: AlbumBookDto
  /** Reads the book's own state again (after a validation, after the draft was dropped). */
  readonly reloadBook: () => void
  /** Set when the draft was just made from the workshop (spec 53, P16). */
  readonly arrival?: EditorArrival | null | undefined
  /** The host has been told, or the draft is gone. */
  readonly onArrivalDone?: (() => void) | undefined
}

/** The way the editor was just opened: the draft was made now, on `target` when one was chosen on the book. */
export interface EditorArrival {
  readonly target: OpenTarget | null
}

/**
 * The host's draft of the book, to read, mend and validate (spec 47, §3 and §6): the proof beside the
 * book, the photograph sheet and the tray of the photographs left out, undo and redo, the dialog that
 * validates, then the state of the book made from it.
 *
 * View-state and one operation per gesture: the rules are the server's (what an operation does, what
 * undoes it, which points the proof raises). A refusal is shown as its sentence and the book stays as it was.
 */
export function BookEditor({
  slug,
  book,
  reloadBook,
  arrival = null,
  onArrivalDone,
}: BookEditorProps) {
  const t = useTranslations()
  const e = t.bookEditor
  const { locale } = useLocale()
  const rawToast = useToast()
  // A phone's sheet covers the toasts: it says a failure itself.
  const [failed, setFailed] = useState<string | null>(null)
  // What was just done, with its way back: said inside an open sheet too.
  // It names the step it undoes: once something else is on top of the stack, the line is gone.
  const [done, setDone] = useState<{ readonly label: string; readonly step: BookEdit } | null>(null)
  // One sentence at a time, short: the host acts again and again, and the toasts must neither pile up over the
  // tray nor outstay their use (the header has its own undo). A failure stays a little longer.
  const toast = useMemo(
    () => ({
      show: (message: string, options: ToastOptions = {}) => {
        const failure = options.tone === 'danger' || options.tone === 'warning'
        setFailed(failure ? message : null)
        setDone(null)
        return rawToast.show(message, {
          ...options,
          // A failure is never wiped by the success that follows it: its own slot.
          slot: failure ? 'book-editor-failure' : 'book-editor',
          durationMs: options.durationMs ?? (failure ? 6_000 : 3_000),
          briefAction: true,
        })
      },
    }),
    [rawToast],
  )
  const d = useBookDraft(slug)
  const phone = useBookPhone()
  // The settings chosen and not applied yet: a sheet that closes must not lose them.
  const [held, setHeld] = useState<{
    readonly of: string
    readonly choices: BookChoices
    readonly tab: BookSettingGroupId | undefined
  } | null>(null)
  const request = useValidateBookDraft()

  // The column holds the settings groups; the proof takes their place when asked, a photograph's sheet over either.
  const [panel, setPanel] = useState<'settings' | 'proof'>('settings')
  const [group, setGroup] = useState<BookSettingGroupId | null>(null)
  const stageRef = useRef<HTMLElement>(null)
  const titleRef = useRef<HTMLHeadingElement>(null)
  const actionsRef = useRef<HTMLDivElement>(null)
  const sideRef = useRef<HTMLDivElement>(null)
  // On a phone the photo panel is a sheet over the lower half and the keyboard covers the rest: the page being
  // written on is brought back to the top, so the caption shows live above the keyboard.
  const phoneScreen = useCallback((): { stage: HTMLElement; editor: Element } | null => {
    // The CSS is a container query on the editor's width (40 rem): the stage is that wide, give or take its padding.
    const stage = stageRef.current
    // The editor's width, not the stage's: beside the inspector the stage is narrower than a phone's screen on a laptop.
    const editor = stage?.closest('[data-book-editor]')
    if (stage === null || editor === null || editor === undefined || editor.clientWidth > 40 * 16)
      return null
    return { stage, editor }
  }, [])
  const showPage = useCallback((): void => {
    const phone = phoneScreen()
    if (phone !== null) revealPage(phone.stage, phone.editor)
  }, [phoneScreen])
  // The next photograph to open is the one chosen on the workshop: the screen it opens on is still settling.
  const arriving = useRef(false)
  const keepPageInView = useCallback(
    (event: { target: EventTarget }): void => {
      const field = event.target
      // Only a field of the open sheet: the tray's own fields keep the page where it is.
      if (
        (field instanceof HTMLTextAreaElement || field instanceof HTMLInputElement) &&
        field.closest('[data-sheet="open"]') !== null
      )
        showPage()
    },
    [showPage],
  )
  // The book opens on its first page (face 2): the face before it is the blank inside of the cover.
  const [face, setFace] = useState(2)
  const [selected, setSelected] = useState<string | null>(null)
  // The page the photograph was touched on: a mission's pages hold copies of photographs that sit on a page of their own too.
  const [selectedPage, setSelectedPage] = useState<string | null>(null)
  const [mode, setMode] = useState<Mode>(null)
  // The drawer of the photographs left out: « Remplacer… » opens it, so does its button under the book.
  const [trayOpen, setTrayOpen] = useState(false)
  const closeTray = useCallback((): void => {
    setTrayOpen(false)
    setMode((now) => (now === 'replace' ? null : now))
  }, [])
  // On a phone the screen around the sheet watches the keyboard.
  useKeyboardInset(selected !== null && !phone)
  const [validating, setValidating] = useState(false)
  const [big, setBig] = useState(false)
  const [reverting, setReverting] = useState(false)
  const [reopened, setReopened] = useState<number | null>(null)
  // « Modifier ce texte »: the text of the Textes tab to open and put the cursor in.
  const [textFocus, setTextFocus] = useState<string | null>(null)
  // The column keeps its own scroll: another content starts at its top, not where the last one was left.
  // (A layout effect: it runs before the Textes group scrolls to the text it was asked for.)
  useLayoutEffect(() => {
    if (sideRef.current !== null) sideRef.current.scrollTop = 0
  }, [panel, selected])

  const { draft, preview } = d
  // A keyboard host keeps their place while a change is saved, or the book asked for, and the buttons are off.
  const keepFocus = useKeptFocus(d.saving || request.busy)
  // « Modifier à nouveau » saves nothing and its button goes.
  const reopen = (revision: number): void => {
    keepFocus()
    setReopened(revision)
  }

  // The list goes with the button that shut it: the focus goes back to what opens it, the chip or else « … ».
  const closeProof = useCallback((): void => {
    const held = document.activeElement
    const inside = held === document.body || sideRef.current?.contains(held) === true
    setPanel('settings')
    if (!inside) return
    const actions = actionsRef.current
    const back =
      actions?.querySelector<HTMLElement>('[data-proof-chip]') ??
      actions?.querySelector<HTMLElement>('button[aria-expanded]')
    back?.focus()
  }, [])

  // The editor is another screen than the settings it was opened from, at the end of their column: it opens at
  // its top, or its pinned actions are left above the foot of the screen.
  const opened = d.phase === 'ready' && draft !== null
  useLayoutEffect(() => {
    // At once, not the page's smooth scroll: whatever measures the screen as it opens sees it in place.
    if (opened) document.documentElement.scrollTo?.({ top: 0, behavior: 'instant' })
  }, [opened])

  // Said once for each time the draft was read again because it changed elsewhere.
  useEffect(() => {
    if (d.changedElsewhere > 0) toast.show(e.changedElsewhere, { tone: 'warning' })
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the count is the event, not the toast api nor the sentence
  }, [d.changedElsewhere])
  useEffect(() => {
    if (d.lost.count > 0) toast.show(d.lost.message, { tone: 'danger' })
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the count is the event, not the toast api nor the sentence
  }, [d.lost.count])

  const marks = useMemo(
    () => (draft === null ? null : marksOf(draft.proof, preview)),
    [draft, preview],
  )
  const place =
    selected === null || preview === null
      ? null
      : (placeOf(preview, selected, selectedPage) ?? placeOf(preview, selected))
  // A photo touched opens the sheet over the lower half: the page it is on goes back in view above it.
  useEffect(() => {
    if (selected === null) return undefined
    const phone = arriving.current ? phoneScreen() : null
    arriving.current = false
    if (phone !== null) return followReveal(phone.stage, phone.editor)
    showPage()
    return undefined
  }, [selected, showPage, phoneScreen])
  const asked = book.status === 'none' ? null : book
  const madeFromThis =
    asked !== null &&
    draft !== null &&
    asked.fromDraftRevision === draft.revision &&
    // A draft made again after « Revenir au livre automatique » counts its revisions from 1: a book asked
    // before it was composed is an older one, not this draft's.
    (draft.composedAt === null || asked.requestedAt >= draft.composedAt) &&
    (asked.status === 'queued' || asked.status === 'running' || asked.status === 'done')
  // The validated book is read as it is until the host asks to change it again.
  const locked = madeFromThis && reopened !== draft.revision

  // Escape leaves what the host is in the middle of: the drawer, then the swapping of a photograph, then the photograph.
  const inMode = mode !== null || trayOpen
  const sheetUp = selected !== null
  const [cropping, setCropping] = useState(false)
  // The immersive editor (direction B of the 20/12 mock-ups): the face, the selection and the drawer stay this editor's own.
  const [fullscreen, setFullscreen] = useState(false)
  const fsButton = useRef<HTMLButtonElement>(null)
  const leaveFullscreen = useCallback((): void => setFullscreen(false), [])
  // Up only while it can be drawn: a validated book or a plan being read again puts it away, whatever asked for it.
  const fsActive = fullscreen && !locked && d.preview !== null
  // A book emptied in full screen has nothing to show there: it is left, not reopened by the undo.
  if (d.empty && fullscreen) setFullscreen(false)
  if (d.empty && big) setBig(false)
  // The button that asked takes the focus back once the page's own editor is in sight again.
  const wasFullscreen = useRef(false)
  useEffect(() => {
    if (wasFullscreen.current && !fsActive) fsButton.current?.focus()
    wasFullscreen.current = fsActive
  }, [fsActive])
  useEffect(() => {
    if (!inMode && !sheetUp && !fsActive && panel !== 'proof') return undefined
    const onKey = (event: KeyboardEvent): void => {
      // A dialog closed by Escape has already handled it. The key is heard on the whole page: on a phone the
      // focus stays on the book after a touch, not in the sheet.
      if (event.key !== 'Escape' || event.defaultPrevented || cropping) return
      if (document.querySelector('dialog[open]') !== null) return
      if (trayOpen) closeTray()
      else if (inMode) setMode(null)
      else if (sheetUp) setSelected(null)
      else if (fsActive) leaveFullscreen()
      else closeProof()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [inMode, sheetUp, cropping, trayOpen, closeTray, fsActive, leaveFullscreen, panel, closeProof])

  const toastAction = useCallback(
    (label: string, onAction: () => void) => ({ label, onAction }),
    [],
  )

  // « F » enters the immersive editor, and leaves it: not while a field takes the letter, nor under a dialog.
  const canFullscreen = !locked && preview !== null
  useEffect(() => {
    if (!canFullscreen) return undefined
    const onKey = (event: KeyboardEvent): void => {
      if (event.key.toLowerCase() !== 'f' || event.defaultPrevented || event.repeat) return
      if (event.ctrlKey || event.metaKey || event.altKey) return
      const target = event.target
      if (
        target instanceof HTMLElement &&
        (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))
      )
        return
      if (document.querySelector('dialog[open]') !== null) return
      event.preventDefault()
      setFullscreen((now) => !now)
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [canFullscreen])

  const doRedo = useCallback(async () => {
    const result = await d.redo()
    if (!result.ok) {
      if (!result.conflict) toast.show(result.message, { tone: 'danger' })
    } else toast.show(e.redone)
  }, [d, toast, e])

  const doUndo = useCallback(async () => {
    const result = await d.undo()
    if (!result.ok) {
      if (!result.conflict) toast.show(result.message, { tone: 'danger' })
    } else toast.show(e.undone, { action: toastAction(e.redo, () => void doRedo()) })
  }, [d, toast, e, toastAction, doRedo])

  // A text typed is the next thing `undo` takes back, as soon as the field is left: the line must not offer it under
  // another name.
  const { type } = d
  const typeText = useCallback(
    (key: string, edit: BookEdit): void => {
      setDone(null)
      type(key, edit)
    },
    [type],
  )
  /** One operation, with the sentence that says it was done and the way back. */
  const run = useCallback(
    async (edit: BookEdit, done: string): Promise<boolean> => {
      const result = await d.apply(edit)
      if (!result.ok) {
        // A conflict has its own sentence, said when the draft is read again.
        if (!result.conflict) toast.show(result.message, { tone: 'danger' })
        return false
      }
      toast.show(done, { action: toastAction(e.undo, () => void doUndo()) })
      if (result.step !== undefined) setDone({ label: done, step: result.step })
      return true
    },
    [d, toast, e, toastAction, doUndo],
  )

  const select = useCallback((photoId: string | null, pageId: string | null = null) => {
    // What was said of the last photograph, done or refused, is not said of this one.
    setDone(null)
    setFailed(null)
    setSelected(photoId)
    setSelectedPage(pageId)
    setMode(null)
    setTrayOpen(false)
    setCropping(false)
  }, [])

  const typed = useMemo(
    () =>
      d.draft === null || d.unsaved === null ? d.draft : withUnsaved(d.draft, d.unsaved.edits),
    [d.draft, d.unsaved],
  )

  const swap = useCallback(
    async (from: { page: string; slot: number }, to: { page: string; slot: number }) => {
      if (from.page === to.page && from.slot === to.slot) return
      const ok = await run({ op: 'swapSlots', a: from, b: to }, e.swapped)
      // The open photograph went where the other one was: its sheet follows it to that page.
      if (!ok || place === null) return
      if (place.pageId === from.page && place.slot === from.slot) setSelectedPage(to.page)
      else if (place.pageId === to.page && place.slot === to.slot) setSelectedPage(from.page)
    },
    [run, e, place],
  )

  // Chosen with the keyboard, a photograph hands the focus to its sheet; put down, the sheet hands it back.
  const focusSheet = useRef(false)
  const openedFrom = useRef<{ photo: string; page: string | null } | null>(null)
  const sheetShown = place !== null
  useEffect(() => {
    if (selected !== null) {
      openedFrom.current = { photo: selected, page: selectedPage }
      // The full screen's tools take the focus themselves, once they have their place.
      if (!focusSheet.current || !sheetShown || fsActive) return
      focusSheet.current = false
      // The page was just placed around the photograph (or the column is at its top): the focus moves nothing.
      sideRef.current
        ?.querySelector<HTMLElement>('[data-book-sheet]')
        ?.focus({ preventScroll: true })
      return
    }
    focusSheet.current = false
    const from = openedFrom.current
    openedFrom.current = null
    // Only a focus the sheet took away with it: one that is somewhere else stays where the host put it.
    if (from === null || document.activeElement !== document.body) return
    const stage = fsActive
      ? document.querySelector<HTMLElement>('[data-book-fullscreen]')
      : (stageRef.current ?? document.querySelector<HTMLElement>('[data-book-phone]'))
    const back =
      Array.from(stage?.querySelectorAll<HTMLElement>('button[data-photo]') ?? []).find(
        (node) =>
          node.dataset['photo'] === from.photo &&
          (from.page === null || node.dataset['page'] === from.page),
      ) ?? stage?.querySelector<HTMLElement>('[aria-roledescription="carousel"]')
    back?.focus({ preventScroll: true })
  }, [selected, selectedPage, sheetShown, fsActive])

  const claimFocus = useCallback((): boolean => {
    const wanted = focusSheet.current
    focusSheet.current = false
    return wanted
  }, [])

  const edit: PageEdit | undefined = useMemo(() => {
    if (locked || marks === null) return undefined
    return {
      selected,
      moving: mode === 'move',
      marks: marks.photos,
      onPick: (at, photoId, byKeyboard) => {
        if (mode === 'move' && place !== null) {
          setMode(null)
          void swap({ page: place.pageId, slot: place.slot }, at)
          return
        }
        // Touching the photograph that is open puts its sheet down.
        focusSheet.current = byKeyboard === true
        select(photoId === selected ? null : photoId, at.page)
      },
      onPickElsewhere: (photoId, byKeyboard) => {
        const at = preview === null ? null : placeOf(preview, photoId)
        if (at === null) return
        if (mode === 'move' && place !== null) {
          setMode(null)
          void swap({ page: place.pageId, slot: place.slot }, { page: at.pageId, slot: at.slot })
          return
        }
        focusSheet.current = byKeyboard === true
        // The book turns to the page whose layout the sheet is about to change.
        setFace(at.face)
        select(photoId === selected ? null : photoId, at.pageId)
      },
      onDrop: (from, to) => void swap(from, to),
      onOpenOption: () => {
        select(null)
        setPanel('settings')
        setGroup('content')
      },
    }
  }, [locked, marks, selected, mode, place, preview, select, swap])

  const see = (item: BookProofItemDto): void => {
    if (preview === null) return
    // A photograph says its own face: a double page shown whole draws it on the right-hand one only.
    const photoId = item.photoIds?.[0]
    const at = photoId === undefined ? null : placeOf(preview, photoId, item.pageId ?? null)
    const found =
      at ??
      (item.pageId !== undefined
        ? faceOfPageId(preview, item.pageId)
        : item.textKey === undefined
          ? null
          : faceOfText(preview, item.textKey))
    if (found !== null) setFace(found.face)
  }

  const editText = (textKey: string): void => {
    setTextFocus(textKey)
    select(null)
    setPanel('settings')
    setGroup('texts')
    // The book turns to the face that draws it, red frame and field side by side.
    const found = preview === null ? null : faceOfText(preview, textKey)
    if (found !== null) setFace(found.face)
  }

  const fix = (item: BookProofItemDto, how: ProofFix): void => {
    if (preview === null) return
    const photoId = item.photoIds?.[0]
    const at = photoId === undefined ? null : placeOf(preview, photoId)
    if (at === null || photoId === undefined) return
    if (how === 'smaller')
      void run({ op: 'setTemplate', page: at.pageId, template: 'single' }, e.resized)
    else {
      setFace(at.face)
      select(photoId, at.pageId)
    }
  }

  // What the host chose on the workshop's book is opened once, when the draft's pages are there.
  const landed = useRef(false)
  const land = useEffectEvent((pages: BookPreviewDto) => {
    const target = arrival?.target ?? null
    if (target === null) return
    const found = findTarget(pages, target)
    // A text has its field whatever page draws it (a chapter’s name is on the timeline too).
    if (target.kind === 'text') {
      setTextFocus(target.textKey)
      setGroup('texts')
    }
    if (found === null) return
    setFace(found.face)
    if (found.place !== null) {
      focusSheet.current = true
      arriving.current = true
      select(found.place.photo.id, found.place.pageId)
    }
  })
  const drawn = draft === null ? null : preview
  useEffect(() => {
    if (landed.current || drawn === null) return
    landed.current = true
    land(drawn)
  }, [drawn])

  const validate = async (): Promise<void> => {
    if (draft === null) return
    const result = await request.run('validate', slug, draft.revision)
    if (!result.ok) {
      toast.show(result.message, { tone: 'danger' })
      d.reload()
      return
    }
    setValidating(false)
    // A validated book has no drawer: it is shut, not left out behind it (Escape would close what nobody sees).
    closeTray()
    setReopened(null)
    reloadBook()
  }

  const revert = async (): Promise<void> => {
    const result = await d.discard()
    setReverting(false)
    if (!result.ok) {
      toast.show(result.message, { tone: 'danger' })
      return
    }
    onArrivalDone?.()
    reloadBook()
  }

  if (d.phase === 'loading' || (d.phase === 'ready' && draft === null)) {
    return (
      <div className={styles['editor']}>
        <Pending label={e.opening} />
      </div>
    )
  }
  if (d.phase === 'failed') {
    return (
      <div className={styles['editor']}>
        <LoadFailure message={d.error ?? ''} onRetry={d.reload} />
      </div>
    )
  }
  if (d.phase === 'missing' || draft === null || marks === null) {
    return (
      <div className={styles['editor']}>
        <Notice tone="warning" variant="boxed" role="status">
          {e.gone}
        </Notice>
        <Button variant="secondary" onClick={reloadBook}>
          {e.goneBack}
        </Button>
      </div>
    )
  }

  const redCount = draft.proof.block.length
  // The book would be made without a text that is not saved.
  const validateWhy =
    redCount > 0 ? e.validateBlocked(redCount) : d.unsaved !== null ? e.validateUnsaved : null
  const toCheck = openPoints(draft.proof).length
  // The texts the proof says do not fit: their faces are framed in red in the preview.
  const overflowKeys = new Set(
    draft.proof.block.flatMap((item) =>
      item.kind === 'textOverflow' && item.textKey !== undefined ? [item.textKey] : [],
    ),
  )
  const validatedWhen =
    asked === null || asked.doneAt === null ? null : formatWhen(asked.doneAt, locale)
  const validUntil =
    asked === null || asked.expiresAt === null ? null : formatDateTime(asked.expiresAt, locale)
  // A caption of the host's that does not fit its place blocks the validation, as a red point of the proof does.
  const tooLong = Object.entries(draft.edits.captions)
    .filter(
      ([photoId, caption]) =>
        caption.mode === 'own' && preview?.fits?.captions[photoId] === 'overflow',
    )
    .map(([photoId]) => photoId)
  const limits: BookLimits = {
    photos: book.albumCounts.photos,
    messages: book.albumCounts.messages,
    maxPhotos: book.offer.maxPhotos,
    maxMessages: book.offer.maxMessages,
    printOffered: book.offer.printVersion,
  }
  // A validated book is the draft as it stands: only what joined the album since can be missing from it.
  let missing: ReturnType<typeof outdatedReasons> = []
  if (locked && asked?.status === 'done') {
    const made = settingsAsMade(asked.options, limits)
    const { publishedSince, messagesSince } = asked
    missing = outdatedReasons({
      made,
      shown: made,
      pagesEdited: false,
      publishedSince,
      messagesSince,
    })
  }
  const summary =
    preview === null
      ? ''
      : t.bookPage.summary(
          preview.pageCount,
          preview.photoCount,
          t.admin.bookStyleNames[preview.style],
        )
  const hiddenMissions = locked ? [] : (preview?.hiddenMissions ?? [])
  // What the photograph's sheet and the full-screen toolbar both act with: one set of handlers, one set of operations.
  const sheetProps: BookPhotoSheetProps | null =
    place !== null && preview !== null
      ? {
          place: place,
          draft: typed ?? draft,
          preview: preview,
          busy: d.saving,
          mode,
          onReplace: () => {
            // Nothing left out to bring in: the replacement is an exchange with a photograph of the book (a
            // mission's photograph cannot be exchanged, so there the sentence says why nothing happens).
            if (draft.tray.total === 0) {
              const { template } = place.page
              if (template === 'missionOpen' || template === 'missionSheet')
                toast.show(e.replaceNothing, { tone: 'warning' })
              else setMode('move')
              return
            }
            setMode('replace')
            setTrayOpen(true)
          },
          onMove: () => setMode('move'),
          onCrop: () => setCropping(true),
          onResize: () =>
            void run(
              {
                op: 'setTemplate',
                page: place.pageId,
                template: resizedLayout(place.page.template, preview.look.heroPages),
              },
              e.resized,
            ),
          onCover: () =>
            void run(
              {
                op: 'setCover',
                photoId: draft.edits.coverPhoto === place.photo.id ? null : place.photo.id,
              },
              e.coverSet,
            ),
          onRemove: () =>
            void run({ op: 'removePhoto', photoId: place.photo.id }, e.removed).then((ok) => {
              if (ok) select(null)
            }),
          onCaption: (caption) =>
            void run({ op: 'setCaption', photoId: place.photo.id, caption }, e.captionChanged),
          onCaptionType: (text) =>
            typeText(`caption:${place.photo.id}`, {
              op: 'setCaption',
              photoId: place.photo.id,
              caption: { mode: 'own', text },
            }),
          onCaptionCancel: () => d.cancelTyping(`caption:${place.photo.id}`),
          onCaptionFlush: d.flushTyping,
          onLayout: (template) =>
            void run({ op: 'setTemplate', page: place.pageId, template }, e.layoutSet),
          onResetPage: () => void run({ op: 'resetPage', page: place.pageId }, e.pageReset),
          onRemoveMission: () =>
            void run({ op: 'deletePage', page: place.pageId }, e.missionRemoved).then((ok) => {
              if (ok) select(null)
            }),
          onCancelMode: () => setMode(null),
          onClose: () => select(null),
        }
      : null
  const trayFor = (placement: 'side' | 'foot' | 'sheet'): React.JSX.Element => (
    <BookTray
      tray={draft.tray}
      open={trayOpen}
      choosing={mode === 'replace'}
      busy={d.saving}
      placement={placement}
      onChoose={(photoId) => {
        if (place === null) return
        void run(
          { op: 'replacePhoto', page: place.pageId, slot: place.slot, photoId },
          e.replaced,
        ).then((ok) => {
          if (!ok) return
          setMode(null)
          setTrayOpen(false)
          setSelected(photoId)
        })
      }}
      onMore={d.moreTray}
      onClose={closeTray}
    />
  )
  const statusLine = (
    <BookStatusLine
      badge={locked ? e.badgeValidated : e.badgeDraft}
      summary={summary}
      validated={locked}
      busy={!d.settled && preview !== null ? t.bookPage.refreshing : ''}
      hint={null}
      tray={
        locked
          ? null
          : {
              total: draft.tray.total,
              open: trayOpen,
              onToggle: () => (trayOpen ? closeTray() : setTrayOpen(true)),
            }
      }
      onRevert={null}
    />
  )
  // In place of the pages once the last photograph is out: the undo brings it back, and so does the automatic book.
  const emptied = (
    <div className={styles['emptied']} data-book-emptied tabIndex={-1}>
      <Notice tone="warning" variant="boxed" role="status">
        {e.noPhotoLeft}{' '}
        <span className={styles['noticeActions']}>
          <button type="button" className={styles['link']} onClick={() => setReverting(true)}>
            {e.revert}
          </button>
        </span>
      </Notice>
    </div>
  )
  const working = madeFromThis && asked !== null && asked.status !== 'done'

  // Said until that text is saved: under the header, and in a phone's open sheet, which hides what is under it.
  // A validated book says it too: the text is missing from the one that was made.
  const unsaved =
    d.unsaved === null ? null : (
      <Notice tone="danger" variant="inline" role="alert">
        {e.textUnsaved}. {d.unsaved.message}{' '}
        <span className={styles['noticeActions']}>
          <button
            type="button"
            className={styles['link']}
            disabled={d.saving}
            onClick={d.retryUnsaved}
          >
            {t.bookPage.retry}
          </button>
        </span>
      </Notice>
    )
  const saveState = d.saving ? e.saving : d.unsaved !== null ? e.textUnsaved : e.saved

  const notices = (
    <>
      {arrival === null || locked ? null : (
        <Notice tone="warning" variant="inline" role="status">
          {e.arrivalNotice}{' '}
          <span className={styles['noticeActions']}>
            <button type="button" className={styles['link']} onClick={() => setReverting(true)}>
              {e.revert}
            </button>
            <button
              type="button"
              className={styles['link']}
              onClick={() => {
                // The notice goes with its button: the focus goes to the editor's title, not to the page.
                titleRef.current?.focus({ preventScroll: true })
                onArrivalDone?.()
              }}
            >
              {e.arrivalDismiss}
            </button>
          </span>
        </Notice>
      )}

      {unsaved}

      {d.error === null ? null : (
        <Notice tone="warning" variant="inline" role="alert">
          {d.error}{' '}
          <button type="button" className={styles['link']} onClick={d.reload}>
            {t.bookPage.retry}
          </button>
        </Notice>
      )}

      {tooLong.length === 0 || locked ? null : (
        <Notice tone="danger" variant="inline" role="alert">
          {e.captionBlocked(tooLong.length)}{' '}
          <button
            type="button"
            className={styles['link']}
            onClick={() => select(tooLong[0] ?? null)}
          >
            {e.captionSee}
          </button>
        </Notice>
      )}

      {locked || asked?.status !== 'done' || (phone && mode !== null) ? null : (
        <BookDraftPdf slug={slug} book={asked} draft={draft} limits={limits} />
      )}
    </>
  )
  const validatedTitle =
    validatedWhen === null || asked === null
      ? e.badgeValidated
      : e.validatedAt(validatedWhen.kind, validatedWhen.day, validatedWhen.time, asked.version)
  // Everything under the title of a finished book: on a phone it opens from the one line of its card.
  const validatedDetail =
    asked === null || working ? null : (
      <>
        <p className={styles['validatedBody']}>
          {t.admin.bookValidatedStyle(t.admin.bookStyleNames[asked.options.style])}
        </p>
        {/* « Le PDF est prêt » would contradict the line that says it is out of date. */}
        {missing.length === 0 ? <p className={styles['validatedBody']}>{e.validatedBody}</p> : null}
        <BookOutdatedNote reasons={missing} />
        {validUntil === null ? null : (
          <p className={styles['validatedBody']}>{t.admin.bookReadyUntil(validUntil)}</p>
        )}
        <BookFiles slug={slug} book={asked} />
      </>
    )
  const validated =
    asked === null ? null : phone && !working ? (
      <BookPhoneCard
        title={missing.length === 0 ? validatedTitle : t.admin.bookOutdated}
        announced={
          <>
            {missing.length === 0 ? e.validatedBody : validatedTitle}
            <BookOutdatedNote reasons={missing} />
          </>
        }
      >
        {missing.length === 0 ? null : <p>{validatedTitle}</p>}
        {validatedDetail}
      </BookPhoneCard>
    ) : (
      <section className={styles['validated']} aria-labelledby="book-validated">
        <h2 id="book-validated" className={styles['validatedTitle']}>
          {!working
            ? validatedTitle
            : asked.status === 'queued'
              ? t.bookPage.queued
              : t.bookPage.running}
        </h2>
        {working ? (
          <p className={styles['validatedBody']}>{t.bookPage.workingNote}</p>
        ) : (
          validatedDetail
        )}
      </section>
    )
  const proofProps: BookProofProps = {
    draft: draft,
    preview: preview,
    locked: locked,
    busy: d.saving,
    onSee: see,
    onFix: fix,
    onEditText: editText,
    onAck: (key, acked) => void run({ op: 'ackProof', key, acked }, acked ? e.acked : e.unacked),
  }
  const proofPanel = (
    <>
      <div className={styles['panelTop']}>
        <IconButton
          variant="solid"
          icon={<CloseIcon />}
          aria-label={e.proofClose}
          onClick={closeProof}
        />
      </div>
      <BookProof {...proofProps} />
    </>
  )
  const missionsOut = (
    <>
      {hiddenMissions.length === 0 ? null : (
        <section className={styles['intro']}>
          <h2 className={styles['introTitle']}>{e.missionsOut}</h2>
          <ul>
            {hiddenMissions.map((hidden) => (
              <li key={hidden.id}>
                {hidden.prompt}{' '}
                <Button
                  variant="secondary"
                  disabled={d.saving}
                  onClick={() =>
                    void run({ op: 'restoreMission', missionId: hidden.id }, e.missionRestored)
                  }
                >
                  {e.restoreMission}
                </Button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  )
  const optionsKey = JSON.stringify(draft.options)
  const settingsFor = (only?: BookSettingGroupId): React.JSX.Element => (
    <BookDraftSettings
      key={optionsKey}
      only={only}
      held={held?.of === optionsKey ? held.choices : null}
      onHold={(choices) => setHeld({ of: optionsKey, choices, tab: only })}
      draft={draft}
      preview={preview}
      limits={limits}
      busy={d.saving}
      onRecompose={d.recompose}
      onApplied={() => toast.show(e.settingsApplied)}
      onError={(message) => toast.show(message, { tone: 'danger' })}
      openGroup={group}
      onOpenGroup={setGroup}
      onEditTitles={() => editText('title')}
      texts={
        <BookTexts
          slug={slug}
          draft={typed ?? draft}
          saved={draft.edits}
          preview={preview}
          busy={d.saving}
          onApply={(edit) => void run(edit, e.textsSaved)}
          onType={typeText}
          onCancel={d.cancelTyping}
          onFlush={d.flushTyping}
          focusKey={group === 'texts' ? textFocus : null}
          onFocused={() => setTextFocus(null)}
        />
      }
    />
  )
  // Chosen on the phone and left in a sheet that was closed: the book would be made without them.
  const unapplied =
    held !== null &&
    held.of === optionsKey &&
    JSON.stringify(held.choices) !== JSON.stringify(choicesOfDraft(draft.options, limits))
  // Keyed: their place among their neighbours is not the same on a phone, and a screen that crosses the width must not
  // mount them again (a crop under way, a caption being written in full screen).
  const overlays = (
    <Fragment key="overlays">
      {fsActive && preview !== null ? (
        <BookFullscreen
          preview={preview}
          face={face}
          onFace={setFace}
          settled={d.settled}
          edit={edit}
          pageMarks={marks.pages}
          overflowKeys={overflowKeys}
          info={[
            locked ? e.badgeValidated : e.badgeDraft,
            summary,
            !d.settled ? t.bookPage.refreshing : '',
          ]
            .filter((part) => part !== '')
            .join(' · ')}
          canUndo={d.canUndo}
          canRedo={d.canRedo}
          saving={d.saving}
          onUndo={() => void doUndo()}
          onRedo={() => void doRedo()}
          validateDisabled={d.saving || !d.settled || tooLong.length > 0 || validateWhy !== null}
          validateWhy={validateWhy}
          onValidate={() => setValidating(true)}
          notice={unsaved}
          sheet={sheetProps}
          claimFocus={claimFocus}
          hiddenMissions={hiddenMissions}
          onRestoreMission={(missionId) =>
            void run({ op: 'restoreMission', missionId }, e.missionRestored)
          }
          tray={trayFor('foot')}
          onExit={leaveFullscreen}
        />
      ) : null}

      {place === null || preview === null ? null : (
        <BookCropDialog
          key={`${place.photo.id}-${cropping}`}
          open={cropping}
          imageUrl={place.photo.displayUrl}
          photo={place.photo}
          aspect={
            (place.page.slots[place.slot]!.w * place.page.span) / place.page.slots[place.slot]!.h
          }
          focal={draft.edits.focal[place.photo.id] ?? null}
          autoFocal={place.page.slots[place.slot]!.autoFocal ?? null}
          busy={d.saving}
          onClose={() => setCropping(false)}
          onSave={(focal) =>
            void run({ op: 'setFocal', photoId: place.photo.id, focal }, e.cropped).then(
              (ok) => ok && setCropping(false),
            )
          }
        />
      )}

      <BookValidateDialog
        key={`${draft.revision}-${validating}`}
        open={validating}
        draft={draft}
        preview={preview}
        unapplied={unapplied}
        requestsLeft={book.requestsLeftToday}
        busy={request.busy}
        onConfirm={() => void validate()}
        onClose={() => setValidating(false)}
        onSee={() => {
          setValidating(false)
          select(null)
          setPanel('proof')
        }}
      />

      <BookBigView open={big} onClose={() => setBig(false)}>
        {preview === null ? null : (
          <BookViewer preview={preview} face={face} onFace={setFace} strip={false} />
        )}
      </BookBigView>

      <ConfirmDialog
        open={reverting}
        title={e.revertTitle}
        description={e.revertHint}
        confirmLabel={e.revert}
        onConfirm={() => void revert()}
        onCancel={() => setReverting(false)}
      />
    </Fragment>
  )

  if (phone) {
    const tabs = locked ? [] : phoneTabs(t, true)
    const failure =
      failed === null ? null : (
        <Notice tone="danger" variant="inline" role="alert">
          {failed}
        </Notice>
      )
    let sheet: BookPhoneSheet | null = null
    if (!locked) {
      if (trayOpen) {
        sheet = { id: 'tray', label: e.trayTitle, ownClose: true, content: trayFor('sheet') }
      } else if (mode === 'move') {
        // The sheet stands aside: the next photograph touched on the book takes the place.
        sheet = null
      } else if (sheetProps !== null) {
        const { photo } = sheetProps.place
        sheet = {
          id: 'photo',
          label: e.photoOf(photo.author ?? photo.byline),
          ownClose: true,
          content: <BookPhotoSheet {...sheetProps} />,
        }
      } else if (panel === 'proof') {
        sheet = { id: 'proof', label: e.proofTitle, content: <BookProof {...proofProps} /> }
      } else if (group !== null) {
        const label =
          group === 'print' ? t.bookPage.groupPrint : tabs.find((tab) => tab.id === group)?.label
        sheet = { id: group, label: label ?? '', content: settingsFor(group) }
      }
      const undoable =
        done === null || done.step !== d.undoTop ? null : (
          <Notice tone="success" variant="inline">
            {done.label}{' '}
            <span className={styles['noticeActions']}>
              <button
                type="button"
                className={styles['link']}
                disabled={d.saving}
                onClick={() => void doUndo()}
              >
                {e.undo}
              </button>
            </span>
          </Notice>
        )
      // Always the same shape, whether anything is said or not: a line that comes or goes above a field being written
      // in must not mount the sheet's content again, which would take the focus and the keyboard.
      if (sheet !== null) {
        sheet = {
          ...sheet,
          content: (
            <>
              {unsaved === null ? null : <div className={styles['pinned']}>{unsaved}</div>}
              {failure}
              {undoable}
              {sheet.content}
            </>
          ),
        }
      }
    }
    const closeSheet = (): void => {
      setFailed(null)
      setDone(null)
      // What lies on top goes first: a dialog over the sheet, then the swap under way, then the sheet.
      if (cropping) setCropping(false)
      else if (validating) setValidating(false)
      else if (reverting) setReverting(false)
      else if (trayOpen) closeTray()
      else if (mode !== null) setMode(null)
      else if (selected !== null) select(null)
      else if (panel === 'proof') setPanel('settings')
      else setGroup(null)
    }
    const openTab = (id: BookSettingGroupId): void => {
      setFailed(null)
      setDone(null)
      select(null)
      setPanel('settings')
      setGroup(id)
    }
    const openProof = (): void => {
      select(null)
      setPanel('proof')
    }
    return (
      <div data-book-editor>
        <BookPhoneScreen
          hidden={fsActive}
          back={{ to: `/admin/events/${encodeURIComponent(slug)}`, label: t.bookPage.back }}
          title={t.admin.book}
          status={<p role="status">{saveState}</p>}
          actions={
            <>
              {locked ? null : (
                <>
                  <IconButton
                    variant="ghost"
                    icon={<UndoIcon />}
                    onClick={() => void doUndo()}
                    disabled={!d.canUndo || d.saving}
                    aria-label={e.undo}
                  />
                  <IconButton
                    variant="ghost"
                    icon={<RedoIcon />}
                    onClick={() => void doRedo()}
                    disabled={!d.canRedo || d.saving}
                    aria-label={e.redo}
                  />
                </>
              )}
              <BookMoreMenu
                actions={[
                  ...(preview === null ? [] : [{ label: e.browse, onSelect: () => setBig(true) }]),
                  ...(locked
                    ? []
                    : [
                        { label: e.proofTitle, onSelect: openProof },
                        {
                          label: e.trayTitle,
                          onSelect: () => {
                            select(null)
                            setTrayOpen(true)
                          },
                        },
                        ...(preview === null
                          ? []
                          : [{ label: e.fsEnter, onSelect: () => setFullscreen(true) }]),
                        { label: t.bookPage.groupPrint, onSelect: () => openTab('print') },
                        { label: e.revert, onSelect: () => setReverting(true) },
                      ]),
                ]}
              />
            </>
          }
          top={
            <>
              {notices}
              {locked ? validated : null}
              {locked ? null : missionsOut}
              {mode !== 'move' || locked ? null : (
                <Notice tone="warning" variant="inline" role="status">
                  {draft.tray.total === 0 ? e.replaceBySwap : e.moveHint}{' '}
                  <span className={styles['noticeActions']}>
                    <button type="button" className={styles['link']} onClick={() => setMode(null)}>
                      {e.cancel}
                    </button>
                  </span>
                </Notice>
              )}
              {locked || toCheck === 0 ? null : (
                <Button
                  variant="secondary"
                  size="sm"
                  className={cx(styles['chip'], redCount > 0 && styles['chipRed'])}
                  data-proof-chip
                  onClick={openProof}
                >
                  {e.checkChip(toCheck)}
                </Button>
              )}
            </>
          }
          book={
            d.empty ? (
              emptied
            ) : preview === null ? (
              <p role="status">{t.bookPage.refreshing}</p>
            ) : (
              <BookViewer
                preview={preview}
                face={face}
                onFace={setFace}
                settled={d.settled}
                strip={false}
                single
                pager
                edit={edit}
                pageMarks={marks.pages}
                overflowKeys={overflowKeys}
              />
            )
          }
          tabs={tabs}
          onTab={(id) => {
            const tab = tabs.find((candidate) => candidate.id === id)
            if (tab !== undefined) openTab(tab.id)
          }}
          sheet={sheet}
          onCloseSheet={closeSheet}
          holdBack={mode === 'move' || cropping || validating || reverting}
          primary={
            locked ? (
              <Button variant="primary" onClick={() => reopen(draft.revision)}>
                {e.editAgain}
              </Button>
            ) : (
              <>
                {validateWhy === null ? null : <p id="book-validate-why">{validateWhy}</p>}
                {unapplied && sheet === null ? (
                  <p>
                    {e.settingsUnapplied}{' '}
                    <button
                      type="button"
                      className={styles['link']}
                      onClick={() => openTab(held?.tab ?? 'style')}
                    >
                      {e.settingsUnappliedSee}
                    </button>
                  </p>
                ) : null}
                <Button
                  variant="primary"
                  onClick={() => setValidating(true)}
                  disabled={
                    d.saving ||
                    preview === null ||
                    !d.settled ||
                    tooLong.length > 0 ||
                    validateWhy !== null
                  }
                  {...(validateWhy !== null ? { 'aria-describedby': 'book-validate-why' } : {})}
                >
                  {e.validate}
                </Button>
              </>
            )
          }
        />
        {overlays}
      </div>
    )
  }

  return (
    <div className={styles['editor']} data-book-editor>
      <header className={styles['top']} hidden={fsActive}>
        <div className={styles['headline']} data-book-head>
          <h1 className={styles['title']} ref={titleRef} tabIndex={-1}>
            {t.admin.book}
          </h1>
          <p
            className={cx(
              styles['saved'],
              d.saving && styles['saving'],
              !d.saving && d.unsaved !== null && styles['unsaved'],
            )}
            role="status"
          >
            {saveState}
          </p>
          {locked ? null : (
            <div className={styles['history']}>
              <IconButton
                variant="solid"
                icon={<UndoIcon />}
                onClick={() => void doUndo()}
                disabled={!d.canUndo || d.saving}
                aria-label={e.undo}
              />
              <IconButton
                variant="solid"
                icon={<RedoIcon />}
                onClick={() => void doRedo()}
                disabled={!d.canRedo || d.saving}
                aria-label={e.redo}
              />
            </div>
          )}
        </div>
      </header>

      <div className={styles['notices']} hidden={fsActive}>
        {notices}
      </div>

      <div
        className={styles['body']}
        hidden={fsActive}
        data-sheet={place !== null && !locked ? 'open' : 'closed'}
      >
        <BookInspector
          open
          labelledBy={null}
          panelRef={sideRef}
          className={styles['side']}
          onFocusCapture={keepPageInView}
        >
          {locked && asked !== null ? (
            validated
          ) : sheetProps !== null ? (
            <BookPhotoSheet {...sheetProps} />
          ) : panel === 'proof' ? (
            <>{proofPanel}</>
          ) : (
            <>
              <p className={styles['editHint']}>{e.editHint}</p>
              {missionsOut}
              {settingsFor()}
            </>
          )}
        </BookInspector>

        <section
          className={styles['stage']}
          ref={stageRef}
          aria-label={t.bookPage.previewLabel}
          aria-busy={!d.settled}
        >
          {preview === null && !d.empty ? null : (
            // The same buttons at the same places on an emptied book: none moves under the pointer.
            <div className={styles['tools']}>
              {statusLine}
              <Button
                variant="secondary"
                size="sm"
                disabled={preview === null}
                onClick={() => setBig(true)}
              >
                {e.browse}
              </Button>
              {locked ? null : (
                <button
                  ref={fsButton}
                  type="button"
                  className={styles['fsButton']}
                  aria-label={e.fsEnter}
                  title={e.fsEnter}
                  disabled={preview === null}
                  onClick={() => setFullscreen(true)}
                >
                  <EnterIcon />
                  <span className={styles['fsLabel']}>{e.fsEnter}</span>
                </button>
              )}
            </div>
          )}
          <div className={styles['viewer']}>
            {d.empty ? (
              emptied
            ) : preview === null ? (
              <>
                <p role="status">{t.bookPage.refreshing}</p>
                {statusLine}
              </>
            ) : (
              <BookViewer
                preview={preview}
                face={face}
                onFace={setFace}
                settled={d.settled}
                strip
                compact
                grouped
                edit={edit}
                pageMarks={marks.pages}
                overflowKeys={overflowKeys}
              />
            )}
          </div>
        </section>

        {locked || fsActive ? null : trayFor('side')}
      </div>

      <div className={styles['barActions']} ref={actionsRef} hidden={fsActive}>
        {locked ? (
          <Button variant="primary" onClick={() => reopen(draft.revision)}>
            {e.editAgain}
          </Button>
        ) : (
          <>
            {toCheck > 0 ? (
              <Button
                variant="secondary"
                className={cx(styles['chip'], redCount > 0 && styles['chipRed'])}
                aria-pressed={panel === 'proof' && place === null}
                data-proof-chip
                onClick={() => {
                  select(null)
                  setPanel('proof')
                  sideRef.current?.scrollIntoView?.({ block: 'nearest' })
                }}
              >
                {e.checkChip(toCheck)}
              </Button>
            ) : null}
            <BookMoreMenu
              className={styles['more']}
              actions={[
                {
                  label: e.proofTitle,
                  onSelect: () => {
                    select(null)
                    setPanel('proof')
                  },
                },
                { label: e.revert, onSelect: () => setReverting(true) },
              ]}
            />
            {validateWhy === null ? null : (
              <span id="book-validate-why" className={styles['validateWhy']}>
                {validateWhy}
              </span>
            )}
            <Button
              variant="primary"
              onClick={() => setValidating(true)}
              disabled={
                d.saving ||
                preview === null ||
                !d.settled ||
                tooLong.length > 0 ||
                validateWhy !== null
              }
              {...(validateWhy !== null ? { 'aria-describedby': 'book-validate-why' } : {})}
            >
              {e.validate}
            </Button>
          </>
        )}
      </div>

      {overlays}
    </div>
  )
}
