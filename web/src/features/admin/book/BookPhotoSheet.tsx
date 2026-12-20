import { Button } from '../../../design-system/components/Button'
import { CloseIcon } from '../../../design-system/components/CloseIcon'
import { IconButton } from '../../../design-system/components/IconButton'
import { cx } from '../../../design-system/classNames'
import type { BookCaptionEdit, BookDraftDto, BookPreviewDto } from '../../../lib/api/dto'
import { BookCaptionField } from './BookCaptionField'
import { useTranslations } from '../../../lib/i18n/useTranslations'
import { LAYOUT_SLOTS, layoutsFor, type PhotoPlace } from './bookEditorModel'
import styles from './BookPhotoSheet.module.css'

export interface BookPhotoSheetProps {
  readonly place: PhotoPlace
  readonly draft: BookDraftDto
  readonly preview: BookPreviewDto
  readonly busy: boolean
  /** A photograph is being replaced or moved: the sheet says so and offers the way out. */
  readonly mode: 'replace' | 'move' | null
  readonly onReplace: () => void
  readonly onMove: () => void
  readonly onCrop: () => void
  readonly onResize: () => void
  readonly onCover: () => void
  readonly onRemove: () => void
  /** The host picked one of the three captions (`null`: the guest's own again). */
  readonly onCaption: (caption: BookCaptionEdit | null) => void
  readonly onCaptionType: (text: string) => void
  readonly onCaptionCancel: () => void
  readonly onCaptionFlush: () => void
  readonly onLayout: (template: string) => void
  readonly onResetPage: () => void
  /** Spec 49: on a mission's page, takes the whole mission (its two pages) out of the book. */
  readonly onRemoveMission: () => void
  readonly onCancelMode: () => void
  /** Puts the sheet down: the photograph is no longer selected. */
  readonly onClose: () => void
}

/** What the proof says of the photograph's resolution: it decides the badge under its name. */
const resolutionOf = (draft: BookDraftDto, photoId: string): 'block' | 'warn' | 'sharp' | null => {
  const about = (kind: string, list: BookDraftDto['proof']['block']) =>
    list.some((item) => item.kind === kind && item.photoIds?.includes(photoId) === true)
  if (about('dpiBlock', draft.proof.block)) return 'block'
  if (about('dpiWarn', draft.proof.check) || about('dpiWarn', draft.proof.acked)) return 'warn'
  return draft.options.printVersion ? 'sharp' : null
}

/** The resolution the proof gives for a photograph that is short of it. */
const dpiOf = (draft: BookDraftDto, photoId: string): number =>
  draft.proof.block.find(
    (item) => item.kind === 'dpiBlock' && item.photoIds?.includes(photoId) === true,
  )?.dpi ?? 0

/**
 * The sheet of the photograph the host touched (spec 47, §3): who sent it, how sharp it prints, and what
 * can be done with it: replace it, swap it, crop it, enlarge it, make it the cover, take it out of the book, or
 * give its page another layout. It decides nothing: every button is one operation the server judges.
 */
export function BookPhotoSheet(props: BookPhotoSheetProps) {
  const { place, draft, preview, busy, mode } = props
  const t = useTranslations()
  const e = t.bookEditor
  const { photo, page } = place
  const mission = page.template === 'missionOpen' || page.template === 'missionSheet'
  const resolution = resolutionOf(draft, photo.id)
  const layouts = layoutsFor(page.photos.length, preview.look.mount)
  const isCover = draft.edits.coverPhoto === photo.id
  const alone = page.photos.length === 1
  const big = page.template === 'full'

  return (
    <section className={styles['sheet']} aria-labelledby="book-photo-title">
      <div className={styles['top']}>
        <h2 className={styles['heading']}>{e.photoHeading}</h2>
        <IconButton
          aria-label={e.closeSheet}
          icon={<CloseIcon />}
          variant="solid"
          onClick={props.onClose}
        />
      </div>
      <div className={styles['who']}>
        <img className={styles['thumb']} src={photo.thumbUrl} alt="" />
        <div className={styles['name']}>
          <p id="book-photo-title" className={styles['title']}>
            {e.photoOf(photo.author ?? photo.byline)}
          </p>
          <p className={styles['meta']}>
            {photo.time} ·{' '}
            <span role="img" aria-label={e.photoHearts(photo.hearts)}>
              <span aria-hidden="true">♥ {photo.hearts}</span>
            </span>{' '}
            · {e.photoPage(place.number)}
          </p>
          {resolution === null ? null : (
            <span className={cx(styles['badge'], styles[resolution])}>
              {resolution === 'sharp'
                ? e.resolutionSharp
                : resolution === 'warn'
                  ? e.resolutionWarn
                  : `${e.resolutionBlock} (${dpiOf(draft, photo.id)} dpi)`}
            </span>
          )}
        </div>
      </div>

      {mode === null ? null : (
        <p className={styles['mode']} role="status">
          {mode === 'replace' ? e.replaceHint : e.moveHint}{' '}
          <button type="button" className={styles['link']} onClick={props.onCancelMode}>
            {e.cancel}
          </button>
        </p>
      )}

      <BookCaptionField
        key={photo.id}
        guestCaption={photo.guestCaption ?? null}
        guestName={photo.author ?? photo.byline}
        edit={draft.edits.captions[photo.id]}
        fit={preview.fits?.captions[photo.id]}
        busy={busy}
        onChoose={props.onCaption}
        onType={props.onCaptionType}
        onCancel={props.onCaptionCancel}
        onFlush={props.onCaptionFlush}
      />

      <h3 className={styles['group']}>{e.actions}</h3>
      <div className={styles['buttons']}>
        <Button variant="secondary" disabled={busy} onClick={props.onReplace}>
          {e.replace}
        </Button>
        {mission ? null : (
          <Button variant="secondary" disabled={busy} onClick={props.onMove}>
            {e.move}
          </Button>
        )}
        <Button variant="secondary" disabled={busy} onClick={props.onCrop}>
          {e.crop}
        </Button>
        {alone && !mission ? (
          <Button variant="secondary" disabled={busy} onClick={props.onResize}>
            {big ? e.shrink : e.enlarge}
          </Button>
        ) : null}
        <Button variant="secondary" disabled={busy} onClick={props.onCover}>
          {isCover ? e.uncover : e.cover}
        </Button>
        <Button variant="danger" disabled={busy} onClick={props.onRemove}>
          {e.remove}
        </Button>
        {mission ? (
          <Button variant="danger" disabled={busy} onClick={props.onRemoveMission}>
            {e.removeMission}
          </Button>
        ) : null}
      </div>

      {layouts.length < 2 ? null : (
        <>
          <h3 className={styles['group']}>{e.layoutHeading(place.number)}</h3>
          <div
            className={styles['layouts']}
            role="group"
            aria-label={e.layoutHeading(place.number)}
          >
            {layouts.map((template) => (
              <button
                key={template}
                type="button"
                className={styles['layout']}
                aria-pressed={page.template === template}
                disabled={busy}
                onClick={() => props.onLayout(template)}
              >
                <span className={styles['plan']} aria-hidden="true">
                  {(LAYOUT_SLOTS[template] ?? []).map(([x, y, w, h], index) => (
                    <i
                      key={index}
                      style={{ left: `${x}%`, top: `${y}%`, width: `${w}%`, height: `${h}%` }}
                    />
                  ))}
                </span>
                <span>{(e.layouts as Record<string, string>)[template] ?? template}</span>
              </button>
            ))}
          </div>
        </>
      )}
      {mission ? null : (
        <button
          type="button"
          className={styles['link']}
          disabled={busy}
          onClick={props.onResetPage}
        >
          {e.resetPage}
        </button>
      )}
    </section>
  )
}
