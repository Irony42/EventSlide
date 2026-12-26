import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Button } from '../../../design-system/components/Button'
import type { BookCaptionEdit, BookDraftDto, BookEdit, BookPreviewDto } from '../../../lib/api/dto'
import { useTranslations } from '../../../lib/i18n/useTranslations'
import { BookCaptionField } from './BookCaptionField'
import { BookGuestbookPanel } from './BookGuestbookPanel'
import { BookTextField, type TextOrigin } from './BookTextField'
import { BOOK_TEXT_LIMITS, photosOf } from './bookEditorModel'
import styles from './BookTexts.module.css'

export interface BookTextsProps {
  readonly slug: string
  readonly draft: BookDraftDto
  /** The texts as the server holds them, which the preview draws: `draft` may show over them what is not saved yet. */
  readonly saved: BookDraftDto['edits']
  readonly preview: BookPreviewDto | null
  readonly busy: boolean
  /** One operation now. */
  readonly onApply: (edit: BookEdit) => void
  /** A text being typed: written when the typing pauses, as one operation per `key`. */
  readonly onType: (key: string, edit: BookEdit) => void
  readonly onCancel: (key: string) => void
  readonly onFlush: () => void
  /** A text to open and put the cursor in (the proof's `textKey`), once. */
  readonly focusKey?: string | null
  /** The text asked for was reached: forget it. */
  readonly onFocused?: () => void
}

function Section(props: {
  readonly title: string
  readonly meta?: string | undefined
  readonly defaultOpen?: boolean
  readonly children: ReactNode
}) {
  return (
    <details className={styles['section']} open={props.defaultOpen === true ? true : undefined}>
      <summary className={styles['summary']}>
        <span className={styles['sectionTitle']}>{props.title}</span>
        {props.meta === undefined ? null : <span className={styles['meta']}>{props.meta}</span>}
      </summary>
      <div className={styles['sectionBody']}>{props.children}</div>
    </details>
  )
}

/** The dedication: a page of its own, added or taken out (its text is never automatic). */
function DedicationFields(props: BookTextsProps) {
  const { draft, preview, busy } = props
  const t = useTranslations()
  const e = t.bookEditor
  const ded = draft.edits.dedication
  const [adding, setAdding] = useState(false)
  // Asked with the keyboard, the fields take the focus the button held; a touch opens no phone keyboard.
  const byKeyboard = useRef(false)
  const fields = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!adding || !byKeyboard.current) return
    byKeyboard.current = false
    fields.current?.querySelector('textarea')?.focus({ preventScroll: true })
  }, [adding])
  const now = useRef({ text: ded?.text ?? '', signature: ded?.signature ?? '' })
  // The fields hold what the host typed until they leave them; an undo or another screen is followed after that.
  const pending = useRef(false)
  useEffect(() => {
    if (ded !== null && !pending.current) now.current = { text: ded.text, signature: ded.signature }
  }, [ded])
  const flush = (): void => {
    pending.current = false
    props.onFlush()
  }
  const send = (patch: Partial<{ text: string; signature: string }>): void => {
    pending.current = true
    now.current = { ...now.current, ...patch }
    if (now.current.text.trim() === '') {
      props.onCancel('dedication')
      // One never saved has nothing to take out: its fields stay under the cursor, to write it again.
      if (props.saved.dedication === null) setAdding(true)
      // The words emptied on a written dedication take it out (the signature alone would print nothing); « Annuler » brings it back.
      else if (patch.text !== undefined) props.onApply({ op: 'setDedication', value: null })
    } else props.onType('dedication', { op: 'setDedication', value: now.current })
  }
  if (ded === null && !adding) {
    return (
      <Button
        type="button"
        variant="secondary"
        size="sm"
        onClick={(event) => {
          // A click made by Enter or Space counts no press of a button.
          byKeyboard.current = event.detail === 0
          setAdding(true)
        }}
      >
        {e.txDedicationAdd}
      </Button>
    )
  }
  return (
    <div ref={fields} className={styles['fields']}>
      <BookTextField
        label={e.txDedicationText}
        textKey="dedication"
        value={ded?.text ?? ''}
        auto=""
        plain
        multiline
        max={BOOK_TEXT_LIMITS.dedicationText}
        origin="host"
        fit={preview?.fits?.texts['dedication']}
        busy={busy}
        onType={(text) => send({ text: text ?? '' })}
        onFlush={flush}
      />
      <BookTextField
        label={e.txDedicationSignature}
        textKey="dedicationSignature"
        value={ded?.signature ?? ''}
        auto=""
        plain
        max={BOOK_TEXT_LIMITS.dedicationSignature}
        origin="host"
        fit={preview?.fits?.texts['dedicationSignature']}
        busy={busy}
        onType={(text) => send({ signature: text ?? '' })}
        onFlush={flush}
      />
      <div>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={busy}
          onClick={() => {
            props.onCancel('dedication')
            setAdding(false)
            if (props.saved.dedication !== null) props.onApply({ op: 'setDedication', value: null })
          }}
        >
          {e.txDedicationRemove}
        </Button>
      </div>
    </div>
  )
}

/** An added page of text: its title and its words, written as one operation. */
function TextPageFields(
  props: BookTextsProps & { readonly page: BookDraftDto['edits']['textPages'][number] },
) {
  const { page, preview, busy } = props
  const t = useTranslations()
  const e = t.bookEditor
  const now = useRef({ title: page.title, text: page.text })
  const pending = useRef(false)
  useEffect(() => {
    if (!pending.current) now.current = { title: page.title, text: page.text }
  }, [page.title, page.text])
  const flush = (): void => {
    pending.current = false
    props.onFlush()
  }
  const send = (patch: Partial<{ title: string; text: string }>): void => {
    pending.current = true
    now.current = { ...now.current, ...patch }
    props.onType(`textPage:${page.id}`, { op: 'setTextPage', id: page.id, ...now.current })
  }
  return (
    <div className={styles['added']}>
      <BookTextField
        label={e.txPageTitle}
        textKey={`textPageTitle:${page.id}`}
        value={page.title}
        auto=""
        plain
        max={BOOK_TEXT_LIMITS.textPageTitle}
        origin="host"
        fit={preview?.fits?.texts[`textPageTitle:${page.id}`]}
        busy={busy}
        onType={(title) => send({ title: title ?? '' })}
        onFlush={flush}
      />
      <BookTextField
        label={e.txPageText}
        textKey={`textPage:${page.id}`}
        value={page.text}
        auto=""
        plain
        multiline
        max={BOOK_TEXT_LIMITS.textPageText}
        origin="host"
        fit={preview?.fits?.texts[`textPage:${page.id}`]}
        busy={busy}
        onType={(text) => send({ text: text ?? '' })}
        onFlush={flush}
      />
      <div>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={busy}
          onClick={() => {
            props.onCancel(`textPage:${page.id}`)
            props.onApply({ op: 'deletePage', page: page.id })
          }}
        >
          {e.txPageRemove}
        </Button>
      </div>
    </div>
  )
}

type Filter = 'all' | 'guest' | 'own' | 'none'

/** « Légendes des photos »: the caption of every photograph in the book, three choices each. */
function CaptionsList(props: BookTextsProps & { readonly preview: BookPreviewDto }) {
  const { draft, preview, busy } = props
  const t = useTranslations()
  const e = t.bookEditor
  const [filter, setFilter] = useState<Filter>('all')
  const places = photosOf(preview)
  const kindOf = (id: string, guest: string | null | undefined): Exclude<Filter, 'all'> => {
    const edit = draft.edits.captions[id]
    if (edit?.mode === 'own') return 'own'
    if (edit?.mode === 'hidden') return 'none'
    return guest !== undefined && guest !== null && guest.trim() !== '' ? 'guest' : 'none'
  }
  const kinds = places.map((place) => kindOf(place.photo.id, place.photo.guestCaption))
  const count = (kind: Filter): number =>
    kind === 'all' ? kinds.length : kinds.filter((k) => k === kind).length
  const filters: readonly (readonly [Filter, string])[] = [
    ['all', e.txFilterAll(count('all'))],
    ['guest', e.txFilterGuest(count('guest'))],
    ['own', e.txFilterOwn(count('own'))],
    ['none', e.txFilterNone(count('none'))],
  ]
  if (places.length === 0) return <p className={styles['hint']}>{e.txCaptionsEmpty}</p>
  return (
    <>
      <div className={styles['filters']} role="group" aria-label={e.txCaptions}>
        {filters.map(([id, label]) => (
          <button
            key={id}
            type="button"
            className={styles['filter']}
            aria-pressed={filter === id}
            onClick={() => setFilter(id)}
          >
            {label}
          </button>
        ))}
      </div>
      <ul className={styles['rows']}>
        {places.map((place, position) => {
          if (filter !== 'all' && kinds[position] !== filter) return null
          const photo = place.photo
          const edit = draft.edits.captions[photo.id]
          return (
            <li key={photo.id} className={styles['row']}>
              <div className={styles['rowHead']}>
                <img className={styles['thumb']} src={photo.thumbUrl} alt="" />
                <span className={styles['rowName']}>{e.photoOf(photo.author ?? photo.byline)}</span>
                <span className={styles['rowPage']}>{e.txCaptionPage(place.number)}</span>
              </div>
              <BookCaptionField
                quiet
                guestCaption={photo.guestCaption ?? null}
                guestName={photo.author ?? photo.byline}
                edit={edit}
                fit={preview.fits?.captions[photo.id]}
                busy={busy}
                onChoose={(caption: BookCaptionEdit | null) =>
                  props.onApply({ op: 'setCaption', photoId: photo.id, caption })
                }
                onType={(text) =>
                  props.onType(`caption:${photo.id}`, {
                    op: 'setCaption',
                    photoId: photo.id,
                    caption: { mode: 'own', text },
                  })
                }
                onCancel={() => props.onCancel(`caption:${photo.id}`)}
                onFlush={props.onFlush}
              />
            </li>
          )
        })}
      </ul>
    </>
  )
}

/**
 * « Textes et légendes » (spec 47, §4.2 and §4.3): every word printed in the book in one place. The automatic text is
 * the grey placeholder, the host writes over it, « Rétablir » brings it back, and the book says at once whether the
 * words fit their place. It decides nothing: each text is one operation the server judges.
 */
export function BookTexts(props: BookTextsProps) {
  const { slug, draft, saved, preview, busy } = props
  const t = useTranslations()
  const e = t.bookEditor
  const edits = draft.edits

  // The automatic text of each name, remembered while the host's own is on screen (the preview then shows theirs). Read
  // against what the server holds: a name given back to the book and not saved yet is still the host's in the preview.
  const [autos, setAutos] = useState<Readonly<Record<string, string>>>({})
  const seen: Record<string, string> = {}
  if (preview !== null) {
    if (saved.texts['title'] === undefined) seen['title'] = preview.cover.title
    if (saved.texts['subtitle'] === undefined) seen['subtitle'] = preview.cover.subtitle
    if (saved.texts['thanksTitle'] === undefined) seen['thanksTitle'] = preview.thanks.heading
    for (const chapter of preview.chapters) {
      const own = saved.chapters[chapter.index]
      if (own?.title === undefined) seen[`chapter:${chapter.index}:title`] = chapter.title
      if (own?.subtitle === undefined) seen[`chapter:${chapter.index}:subtitle`] = chapter.subtitle
    }
  }
  if (Object.entries(seen).some(([key, text]) => autos[key] !== text))
    setAutos({ ...autos, ...seen })

  const originOf = (key: string): TextOrigin => preview?.textOrigins?.[key] ?? 'auto'
  const fitOf = (key: string) => preview?.fits?.texts[key]

  const hostText = (
    key: 'title' | 'subtitle' | 'back' | 'thanksTitle' | 'endNote',
    label: string,
  ) => (
    <BookTextField
      key={key}
      textKey={key}
      label={label}
      value={edits.texts[key] ?? null}
      auto={autos[key] ?? ''}
      max={BOOK_TEXT_LIMITS[key]}
      multiline={key === 'back' || key === 'endNote'}
      origin={originOf(key)}
      fit={fitOf(key)}
      busy={busy}
      onType={(text) => props.onType(`text:${key}`, { op: 'setText', key, text })}
      onFlush={props.onFlush}
      onRestore={() => {
        props.onCancel(`text:${key}`)
        props.onApply({ op: 'setText', key, text: null })
      }}
    />
  )
  const chapterText = (index: number, field: 'title' | 'subtitle', label: string) => {
    const key = `chapter:${index}:${field}`
    return (
      <BookTextField
        key={key}
        textKey={key}
        label={label}
        value={edits.chapters[index]?.[field] ?? null}
        auto={autos[key] ?? ''}
        max={field === 'title' ? BOOK_TEXT_LIMITS.chapterTitle : BOOK_TEXT_LIMITS.chapterSubtitle}
        origin={originOf(key)}
        fit={fitOf(key)}
        busy={busy}
        onType={(text) => props.onType(key, { op: 'setChapterText', chapter: index, field, text })}
        onFlush={props.onFlush}
        onRestore={() => {
          props.onCancel(key)
          props.onApply({ op: 'setChapterText', chapter: index, field, text: null })
        }}
      />
    )
  }

  // « Modifier ce texte »: the section holding the text opens and the cursor goes in it.
  const root = useRef<HTMLDivElement>(null)
  const { focusKey, onFocused } = props
  useEffect(() => {
    // The sections of the chapters and of the captions wait for the preview: the cursor goes in once they are there.
    if (focusKey === null || focusKey === undefined || preview === null) return
    const reach = (): void => {
      const field = [
        ...(root.current?.querySelectorAll<HTMLElement>('[data-text-key]') ?? []),
      ].find((node) => node.dataset['textKey'] === focusKey)
      const details = field?.closest('details')
      if (details != null) details.open = true
      field?.scrollIntoView?.({ block: 'center' })
      field?.querySelector<HTMLElement>('input, textarea')?.focus({ preventScroll: true })
      onFocused?.()
    }
    // In a phone's sheet (spec 53, P17) these fields mount before the dialog is shown, which then takes the
    // focus itself: the field is reached once it is up.
    if (root.current?.closest('dialog:not([open])') == null) {
      reach()
      return undefined
    }
    const frame = requestAnimationFrame(reach)
    return () => cancelAnimationFrame(frame)
  }, [focusKey, onFocused, preview])

  const coverCount = draft.options.printVersion ? 3 : 2
  // Only the chapter texts this book prints are offered (a book of one part names it in few styles).
  const chapters = preview?.chapters.filter((c) => c.printed.title || c.printed.subtitle) ?? []
  const chapterFields = chapters.reduce(
    (count, c) => count + Number(c.printed.title) + Number(c.printed.subtitle),
    0,
  )
  return (
    <div className={styles['texts']} ref={root}>
      <p className={styles['hint']}>{e.txIntro}</p>

      <Section title={e.txCover} meta={e.txCount(coverCount)} defaultOpen>
        {hostText('title', e.txTitle)}
        {hostText('subtitle', e.txSubtitle)}
        {draft.options.printVersion ? hostText('back', e.txBack) : null}
      </Section>

      {chapters.length > 0 ? (
        <Section title={e.txChapters} meta={e.txCount(chapterFields)}>
          {chapters.map((chapter) => (
            <div key={chapter.index} className={styles['group']}>
              {chapter.printed.title
                ? chapterText(chapter.index, 'title', e.txChapterTitle(chapter.index + 1))
                : null}
              {chapter.printed.subtitle
                ? chapterText(chapter.index, 'subtitle', e.txChapterSubtitle(chapter.index + 1))
                : null}
            </div>
          ))}
        </Section>
      ) : null}

      <Section
        title={e.txDedication}
        meta={edits.dedication === null ? undefined : e.txDedicationMeta}
      >
        <DedicationFields {...props} />
      </Section>

      <Section title={e.txThanks}>
        {hostText('thanksTitle', e.txThanksTitle)}
        {hostText('endNote', e.txEndNote)}
      </Section>

      <Section
        title={e.txPages}
        meta={edits.textPages.length === 0 ? e.txPagesNone : e.txCount(edits.textPages.length)}
      >
        {edits.textPages.map((page) => (
          <TextPageFields key={page.id} {...props} page={page} />
        ))}
        <div>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={busy}
            onClick={() => props.onApply({ op: 'addTextPage', chapter: null })}
          >
            {e.txPageAdd}
          </Button>
        </div>
      </Section>

      {preview === null ? null : (
        <Section
          title={e.txCaptions}
          meta={e.txCaptionsOf(
            photosOf(preview).filter((place) => {
              const edit = edits.captions[place.photo.id]
              if (edit !== undefined) return edit.mode === 'own'
              return (place.photo.guestCaption ?? '').trim() !== ''
            }).length,
            photosOf(preview).length,
          )}
        >
          <CaptionsList {...props} preview={preview} />
        </Section>
      )}

      <Section title={e.txGuestbook} defaultOpen={false}>
        <BookGuestbookPanel
          slug={slug}
          included={draft.options.includeGuestbook}
          excluded={edits.guestbook.excluded}
          quote={edits.guestbook.quote}
          busy={busy}
          onApply={props.onApply}
        />
      </Section>
    </div>
  )
}
