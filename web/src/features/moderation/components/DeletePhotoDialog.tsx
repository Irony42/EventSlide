import { ConfirmDialog } from '../../../design-system/components/ConfirmDialog'
import { useTranslations } from '../../../lib/i18n/useTranslations'
import type { ModerationPhotoDto } from '../../../lib/api/dto'

export interface DeletePhotoDialogProps {
  /** The photo the host asked to delete, or `null` when nothing is being asked. */
  readonly photo: ModerationPhotoDto | null
  /** The deletion is being sent: the confirm button spins and the dialog stays. */
  readonly busy: boolean
  readonly onConfirm: () => void
  readonly onCancel: () => void
}

/**
 * The question before a photo is deleted for good, the same on the laptop and on the phone.
 *
 * It names the photo, because whatever showed it (the viewer, the card in hand, the strip) is
 * behind the dialog or already closed, and test shots look alike. It says what goes and what does
 * not: a copy a guest already saved is out of anybody's reach.
 */
export function DeletePhotoDialog({ photo, busy, onConfirm, onCancel }: DeletePhotoDialogProps) {
  const t = useTranslations()

  return (
    <ConfirmDialog
      open={photo !== null}
      title={t.moderation.confirmDeleteTitle}
      description={t.moderation.confirmDeleteBody}
      confirmLabel={t.moderation.confirmDeleteLabel}
      busy={busy}
      onCancel={() => {
        if (!busy) onCancel()
      }}
      onConfirm={onConfirm}
    >
      {photo === null ? null : (
        <p>
          {(photo.kind === 'clip' ? t.moderation.videoOf : t.moderation.photoOf)(
            photo.authorName ?? t.moderation.anonymousInName,
          )}
          {photo.caption === null ? null : ` — ${photo.caption}`}
        </p>
      )}
    </ConfirmDialog>
  )
}
