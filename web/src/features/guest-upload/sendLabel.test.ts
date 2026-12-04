import { describe, expect, it } from 'vitest'
import { fr } from '../../lib/i18n/fr'
import { sendPlan, type SendPlanInput } from './sendLabel'

const noClip: SendPlanInput['clip'] = {
  chosen: false,
  stage: 'idle',
  retryable: false,
  trimmed: false,
}
const readyClip: SendPlanInput['clip'] = { ...noClip, chosen: true, stage: 'ready' }

describe('sendPlan', () => {
  it('says "Envoyer" and sends nothing while nothing is chosen', () => {
    expect(sendPlan({ photos: 0, clip: noClip }, fr)).toEqual({
      sendsPhotos: false,
      sendsClip: false,
      count: 0,
      label: fr.upload.send,
    })
  })

  it('counts the photographs of the queue', () => {
    const plan = sendPlan({ photos: 3, clip: noClip }, fr)
    expect(plan).toMatchObject({ sendsPhotos: true, sendsClip: false, count: 3 })
    expect(plan.label).toBe(fr.upload.sendCount(3))
  })

  it('sends a chosen video alone with its own wording', () => {
    expect(sendPlan({ photos: 0, clip: readyClip }, fr)).toMatchObject({
      sendsClip: true,
      count: 1,
      label: fr.upload.clipSend,
    })
  })

  it('says "Envoyer cet extrait" for a video the guest trimmed', () => {
    expect(sendPlan({ photos: 0, clip: { ...readyClip, trimmed: true } }, fr).label).toBe(
      fr.upload.clipSendTrimmed,
    )
  })

  it('sends photographs and the video with one press', () => {
    const plan = sendPlan({ photos: 2, clip: readyClip }, fr)
    expect(plan).toMatchObject({ sendsPhotos: true, sendsClip: true, count: 3 })
    expect(plan.label).toBe(fr.upload.sendWithClip(2))
  })

  it('offers "Réessayer" only for a failure another attempt could fix', () => {
    const failed = { ...readyClip, stage: 'failed' as const }
    expect(sendPlan({ photos: 0, clip: { ...failed, retryable: true } }, fr)).toMatchObject({
      sendsClip: true,
      label: fr.app.retry,
    })
    expect(sendPlan({ photos: 0, clip: failed }, fr)).toMatchObject({
      sendsClip: false,
      label: fr.upload.send,
    })
  })

  it.each(['uploading', 'queued', 'running', 'waiting', 'done'] as const)(
    'does not send a video again while it is %s',
    (stage) => {
      expect(sendPlan({ photos: 0, clip: { ...readyClip, stage } }, fr).sendsClip).toBe(false)
    },
  )
})
