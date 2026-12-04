import type { HostFeedback } from '../../../domain/feedback/hostFeedback'
import type { OperatorFeedbackRow } from '../../../application/ports/hostFeedbackRepository'
import type { MyFeedbackState } from '../../../application/usecases/feedback/myFeedback'
import type { FeedbackAskDto, MyFeedbackDto, MyFeedbackStateDto, SiteFeedbackDto } from './dto'

/** What an author reads back of their own feedback. */
export const toMyFeedbackDto = (feedback: HostFeedback): MyFeedbackDto => ({
  rating: feedback.rating,
  text: feedback.text,
  publish: feedback.publish,
  signatureName: feedback.signatureName,
  occasion: feedback.occasion,
  createdAt: feedback.createdAt.toISOString(),
})

const toAskDto = (ask: NonNullable<MyFeedbackState['ask']>): FeedbackAskDto => ({
  eventSlug: ask.eventSlug,
  eventName: ask.eventName,
  photoCount: ask.photoCount,
  startsAt: ask.startsAt === null ? null : ask.startsAt.toISOString(),
})

export const toMyFeedbackStateDto = (state: MyFeedbackState): MyFeedbackStateDto => ({
  enabled: state.enabled,
  site: state.site,
  ask: state.ask === null ? null : toAskDto(state.ask),
  feedback: state.feedback === null ? null : toMyFeedbackDto(state.feedback),
})

/**
 * A row of the operator's page. **A `withdrawn` row is a trace to remove from the site**: whatever the author still
 * holds (their text, their name, their occasion) is not the operator's to read once the publication was taken back, so
 * the row says none of it, whatever the stored row carries.
 */
export const toSiteFeedbackDto = ({
  feedback,
  clientName,
  eventName,
}: OperatorFeedbackRow): SiteFeedbackDto => {
  const trace = feedback.status === 'withdrawn'
  return {
    id: feedback.id,
    createdAt: feedback.createdAt.toISOString(),
    rating: feedback.rating,
    text: trace ? '' : feedback.text,
    locale: feedback.locale,
    publish: trace ? false : feedback.publish,
    signatureName: trace ? null : feedback.signatureName,
    occasion: trace ? null : feedback.occasion,
    status: feedback.status,
    clientName,
    eventName,
    photoCount: feedback.eventPhotoCount,
  }
}
