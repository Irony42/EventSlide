import { useState } from 'react'
import { Button } from '../../../design-system/components/Button'
import { CheckboxField } from '../../../design-system/components/CheckboxField'
import { Dialog } from '../../../design-system/components/Dialog'
import { Notice } from '../../../design-system/components/Notice'
import type { BookDraftDto, BookPreviewDto } from '../../../lib/api/dto'
import { useTranslations } from '../../../lib/i18n/useTranslations'
import { faceOfPageId, openPoints } from './bookEditorModel'
import { pointText } from './bookProofText'
import styles from './BookValidateDialog.module.css'

export interface BookValidateDialogProps {
  readonly open: boolean
  readonly draft: BookDraftDto
  readonly preview: BookPreviewDto | null
  /** Books the host may still ask for in the rolling day. */
  /** Settings chosen and not applied: the book is made without them, and the dialog says so. */
  readonly unapplied?: boolean
  readonly requestsLeft: number
  readonly busy: boolean
  readonly onConfirm: () => void
  readonly onClose: () => void
  /** « Les voir »: the window closes on the list of the points. */
  readonly onSee?: (() => void) | undefined
}

/**
 * « Valider le livre ? »: what the PDF will be made of, in a few lines, and the host's word that
 * they read the texts, the captions and the names. The button stays off while the proof has a red
 * point (the server refuses anyway, `book.proofBlocking`) and until the box is ticked.
 */
export function BookValidateDialog(props: BookValidateDialogProps) {
  const { open, draft, preview, requestsLeft, busy } = props
  const t = useTranslations()
  const e = t.bookEditor
  const [read, setRead] = useState(false)
  const blocked = draft.proof.block
  const first = blocked[0]
  const pages = preview?.pageCount ?? draft.plan.pages.length
  const photos = preview?.photoCount ?? 0
  const left = openPoints(draft.proof).filter(({ level }) => level === 'check').length
  const where =
    first?.pageId === undefined || preview === null
      ? null
      : faceOfPageId(preview, first.pageId)?.number

  return (
    <Dialog
      open={open}
      title={e.validateTitle}
      description={e.validateIntro}
      onClose={props.onClose}
      footer={
        <div className={styles['footer']}>
          <Button variant="secondary" onClick={props.onClose}>
            {e.keepReading}
          </Button>
          <Button
            variant="primary"
            loading={busy}
            disabled={blocked.length > 0 || !read || requestsLeft < 1}
            onClick={props.onConfirm}
          >
            {e.validateConfirm}
          </Button>
        </div>
      }
    >
      <dl className={styles['facts']}>
        <dt>{e.factPages}</dt>
        <dd>{e.factPagesValue(pages)}</dd>
        <dt>{e.factPhotos}</dt>
        <dd>{photos}</dd>
        <dt>{e.factStyle}</dt>
        <dd>{t.admin.bookStyleNames[draft.options.style]}</dd>
        <dt>{e.factPrint}</dt>
        <dd>{draft.options.printVersion ? e.factPrintYes : e.factPrintNo}</dd>
        <dt>{e.factCheck}</dt>
        <dd>
          {e.factCheckValue(draft.proof.acked.length, left)}
          {props.onSee === undefined || blocked.length + left === 0 ? null : (
            <>
              {' '}
              <button type="button" className={styles['see']} onClick={props.onSee}>
                {e.factCheckSee}
              </button>
            </>
          )}
        </dd>
      </dl>

      {props.unapplied === true ? (
        <Notice tone="warning" variant="boxed">
          {e.settingsUnappliedValidate}
        </Notice>
      ) : null}

      {first === undefined ? null : (
        <Notice tone="warning" variant="boxed">
          {e.blockedFirst(blocked.length, pointText(t, first, preview).title, where ?? null)}
        </Notice>
      )}
      <p className={styles['left']}>{e.requestsLeft(requestsLeft)}</p>
      <CheckboxField label={e.readBox} checked={read} onChange={setRead} />
    </Dialog>
  )
}
