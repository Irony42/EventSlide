import { useId, type ChangeEvent, type Ref } from 'react'
import { RingTile } from '../../../design-system/components/RingTile'
import { useTranslations } from '../../../lib/i18n/useTranslations'
import styles from './PhotoPicker.module.css'

/**
 * The two ways a guest gets a photo into the queue: the library, and the camera.
 *
 * **And a video, when the host allows them** (`acceptsClips`): both inputs then take photos and
 * videos alike, the camera offers its own Photo / Vidéo switch, and the page sorts the pick
 * (`pickRouting.ts`). A guest no longer has to know beforehand that a video goes elsewhere, and
 * the pane has no "Vidéo" button to unfold.
 *
 * Both are `<input type="file">` with the real element left in the tab order and
 * merely made transparent over its label, so Tab reaches it and Enter opens the
 * picker. A `<div onClick>` that called `input.click()` — 1.0's approach — is
 * unreachable by keyboard and invisible to a screen reader.
 *
 * `capture="environment"` on the second one is what lets a guest shoot without
 * leaving the page. Without it they leave for the camera app, come back to a reloaded
 * page, and the queue is gone.
 *
 * **On a disposable-camera evening (spec 23) there is one button, and it opens the camera**
 * (`cameraFirst`): the attribute is a best effort, with nothing enforced on the server (the EXIF is
 * stripped and the origin of a file cannot be verified), so a browser that ignores it simply opens
 * the picker. The roll's cap is what keeps a guest with a broken camera from any drift.
 */

export interface PhotoPickerProps {
  readonly onPick: (files: readonly File[]) => void
  /**
   * The library input, for a page that has to move focus here — the privacy notice hands
   * the guest to it after "J'ai compris", so the next Enter opens the picker instead of
   * starting again from the top of the document.
   */
  readonly libraryRef?: Ref<HTMLInputElement>
  /** A disposable-camera evening: the one button opens the camera, as the one-shot film it is. */
  readonly cameraFirst?: boolean
  /** The host allows video: the pickers take videos too, and say so. */
  readonly acceptsClips?: boolean
}

export function PhotoPicker({
  onPick,
  libraryRef,
  cameraFirst = false,
  acceptsClips = false,
}: PhotoPickerProps) {
  const t = useTranslations()
  const libraryId = useId()
  const cameraId = useId()

  const accept = acceptsClips ? 'image/*,video/*' : 'image/*'
  const cameraLabel = acceptsClips ? t.upload.takePhotoOrClip : t.upload.takePhoto

  const handle = (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? [])
    // Cleared, so picking the same photo again still fires a change event. Otherwise a
    // guest who removed a photo by mistake cannot re-select it.
    event.target.value = ''
    if (files.length > 0) onPick(files)
  }

  // The inputs are the controls and keep everything they had: the tile is a label stretched over its
  // input (spec 42), so the role, the name, `capture`, `multiple` and the change handler are the input's.
  if (cameraFirst) {
    return (
      <div className={styles['picker']}>
        <RingTile
          as="label"
          icon="camera"
          className={styles['tile']}
          control={
            <input
              ref={libraryRef}
              id={libraryId}
              data-testid="photo-input"
              type="file"
              accept={accept}
              capture="environment"
              multiple
              onChange={handle}
            />
          }
        >
          {cameraLabel}
        </RingTile>
      </div>
    )
  }

  return (
    <div className={styles['picker']}>
      <RingTile
        as="label"
        icon="layout"
        className={styles['tile']}
        control={
          <input
            ref={libraryRef}
            id={libraryId}
            data-testid="photo-input"
            type="file"
            accept={accept}
            multiple
            onChange={handle}
          />
        }
      >
        {acceptsClips ? t.upload.addPhotosOrClips : t.upload.addPhotos}
      </RingTile>

      <RingTile
        as="label"
        icon="camera"
        className={styles['tile']}
        control={
          <input
            id={cameraId}
            type="file"
            accept={accept}
            capture="environment"
            onChange={handle}
          />
        }
      >
        {cameraLabel}
      </RingTile>
    </div>
  )
}
