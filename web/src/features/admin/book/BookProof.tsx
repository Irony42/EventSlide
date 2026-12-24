import { Button } from '../../../design-system/components/Button'
import { cx } from '../../../design-system/classNames'
import type { BookDraftDto, BookPreviewDto, BookProofItemDto } from '../../../lib/api/dto'
import { useTranslations } from '../../../lib/i18n/useTranslations'
import type { ProofLevel } from './BookPageEdit'
import { faceOfPageId, faceOfText, placeOf } from './bookEditorModel'
import { pointText } from './bookProofText'
import styles from './BookProof.module.css'

export interface BookProofProps {
  readonly draft: BookDraftDto
  readonly preview: BookPreviewDto | null
  /** The host is not allowed to write (a validated book is read as it is). */
  readonly locked: boolean
  readonly busy: boolean
  /** « Voir page N »: open the book there. */
  readonly onSee: (item: BookProofItemDto) => void
  /** The correction in one gesture, when the point has one. */
  readonly onFix: (item: BookProofItemDto, fix: ProofFix) => void
  /** « Modifier ce texte »: the Textes tab, on the text this point is about. */
  readonly onEditText: (textKey: string) => void
  readonly onAck: (key: string, acked: boolean) => void
}

export type ProofFix = 'smaller' | 'layout'

/**
 * The proof (spec 47, 4.7), beside the book: how many points are red, yellow and good, then the
 * points. Every point says where it is and, when it can, mends itself in one gesture; a yellow one
 * may be left as it is. It states no rule: the server's proof says which points there are.
 */
export function BookProof({
  draft,
  preview,
  locked,
  busy,
  onSee,
  onFix,
  onEditText,
  onAck,
}: BookProofProps) {
  const t = useTranslations()
  const e = t.bookEditor
  const { proof } = draft

  const card = (item: BookProofItemDto, level: ProofLevel | 'acked') => {
    const text = pointText(t, item, preview, draft.edits.captions)
    const page =
      preview === null
        ? null
        : item.pageId !== undefined
          ? faceOfPageId(preview, item.pageId)
          : item.textKey !== undefined
            ? faceOfText(preview, item.textKey)
            : item.photoIds?.[0] === undefined
              ? null
              : placeOf(preview, item.photoIds[0])
    const place = page === null ? null : page.number
    const textKey = item.kind === 'textOverflow' ? item.textKey : undefined
    const fixes = fixesOf(item, preview)
    const shown =
      preview === null || item.photoIds?.[0] === undefined
        ? null
        : (placeOf(preview, item.photoIds[0])?.photo ?? null)
    return (
      <li key={item.key} className={cx(styles['point'], styles[level])}>
        <span className={styles['glyph']} aria-hidden="true">
          {level === 'block' ? '!' : level === 'check' ? '!' : '✓'}
        </span>
        {shown === null ? null : (
          <figure className={styles['shot']}>
            <img src={shown.thumbUrl} alt="" />
            <figcaption>{shown.time}</figcaption>
          </figure>
        )}
        <div className={styles['text']}>
          <p className={styles['title']}>{text.title}</p>
          {text.body === '' ? null : <p className={styles['body']}>{text.body}</p>}
          <div className={styles['actions']}>
            {place === null ? null : (
              <Button variant="secondary" size="sm" onClick={() => onSee(item)}>
                {e.seePage(place)}
              </Button>
            )}
            {locked || textKey === undefined ? null : (
              <Button variant="secondary" size="sm" onClick={() => onEditText(textKey)}>
                {e.proofEditText}
              </Button>
            )}
            {locked || level === 'acked'
              ? null
              : fixes.map((fix) => (
                  <Button
                    key={fix}
                    variant="ghost"
                    size="sm"
                    disabled={busy}
                    onClick={() => onFix(item, fix)}
                  >
                    {fix === 'smaller' ? e.makeSmaller : e.changeLayout}
                  </Button>
                ))}
            {locked || level === 'block' ? null : (
              <Button
                variant="ghost"
                size="sm"
                className={styles['leave']}
                disabled={busy}
                onClick={() => onAck(item.key, level !== 'acked')}
              >
                {level === 'acked' ? e.checkAgain : e.leaveAsIs}
              </Button>
            )}
          </div>
        </div>
      </li>
    )
  }

  return (
    <section className={styles['proof']} aria-labelledby="book-proof-title">
      <h2 id="book-proof-title" className={styles['heading']}>
        {e.proofTitle}
      </h2>
      <p className={styles['intro']}>{e.proofIntro}</p>

      <ul className={styles['tiles']} aria-label={e.proofCounts}>
        <li className={cx(styles['tile'], styles['red'])}>
          <strong>{proof.block.length}</strong>
          <span>{e.tileRed}</span>
        </li>
        <li className={cx(styles['tile'], styles['yellow'])}>
          <strong>{proof.check.length}</strong>
          <span>{e.tileYellow}</span>
        </li>
        <li className={cx(styles['tile'], styles['green'])}>
          <strong>{proof.ok.length}</strong>
          <span>{e.tileGreen}</span>
        </li>
      </ul>

      {proof.block.length === 0 && proof.check.length === 0 ? (
        <p className={styles['clear']} role="status">
          {e.proofClear}
        </p>
      ) : null}

      {proof.block.length === 0 ? null : (
        <>
          <h3 className={styles['group']}>{e.groupRed}</h3>
          <ul className={styles['list']}>{proof.block.map((item) => card(item, 'block'))}</ul>
        </>
      )}
      {proof.check.length === 0 ? null : (
        <>
          <h3 className={styles['group']}>{e.groupYellow}</h3>
          <ul className={styles['list']}>{proof.check.map((item) => card(item, 'check'))}</ul>
        </>
      )}
      {proof.acked.length === 0 ? null : (
        <>
          <h3 className={styles['group']}>{e.groupAcked}</h3>
          <ul className={styles['list']}>{proof.acked.map((item) => card(item, 'acked'))}</ul>
        </>
      )}
      {proof.info
        .filter((item) => item.kind === 'newPhotos')
        .map((item) => (
          <p key={item.key} className={styles['info']}>
            {e.newPhotos(item.count ?? 0)}
          </p>
        ))}
    </section>
  )
}

/** The mends a point offers: only for a photograph that is on a page of the draft. */
const fixesOf = (item: BookProofItemDto, preview: BookPreviewDto | null): readonly ProofFix[] => {
  if (preview === null || item.photoIds?.[0] === undefined) return []
  const place = placeOf(preview, item.photoIds[0])
  if (place === null) return []
  if (item.kind === 'dpiBlock' || item.kind === 'dpiWarn') {
    return ['full', 'bleedPage', 'bleedSpread'].includes(place.page.template)
      ? ['smaller']
      : ['layout']
  }
  if (item.kind === 'captionNoBox') return ['layout']
  return []
}
