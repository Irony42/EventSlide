import type { UiText } from '../../lib/i18n/translations'
import type { ClipStage } from './hooks/useClipUpload'

/**
 * What the pane's one send button sends, and what it says.
 *
 * The photographs of the queue and a video chosen through the same pickers leave with one press
 * and one caption: a guest who picked three photos and a video sees "Envoyer les 3 photos et la
 * vidéo" and presses once. The video's own wording is kept when it goes alone ("Envoyer cet
 * extrait" after a trim, "Réessayer" after a failure that another attempt could fix), because
 * that is what the clip used to say on its own button.
 */

export interface SendPlanInput {
  /** Photographs of the queue that a press would send. */
  readonly photos: number
  readonly clip: {
    readonly chosen: boolean
    readonly stage: ClipStage
    readonly retryable: boolean
    readonly trimmed: boolean
  }
}

export interface SendPlan {
  readonly sendsPhotos: boolean
  readonly sendsClip: boolean
  /** What a press would send, counted: the badge on the seal. */
  readonly count: number
  readonly label: string
}

export const sendPlan = ({ photos, clip }: SendPlanInput, t: UiText): SendPlan => {
  const sendsPhotos = photos > 0
  const sendsClip =
    clip.chosen && (clip.stage === 'ready' || (clip.stage === 'failed' && clip.retryable))
  const count = photos + (sendsClip ? 1 : 0)

  if (sendsPhotos && sendsClip) {
    return { sendsPhotos, sendsClip, count, label: t.upload.sendWithClip(photos) }
  }
  if (sendsPhotos) return { sendsPhotos, sendsClip, count, label: t.upload.sendCount(photos) }
  if (sendsClip) {
    const label =
      clip.stage === 'failed'
        ? t.app.retry
        : clip.trimmed
          ? t.upload.clipSendTrimmed
          : t.upload.clipSend
    return { sendsPhotos, sendsClip, count, label }
  }
  return { sendsPhotos, sendsClip, count, label: t.upload.send }
}
