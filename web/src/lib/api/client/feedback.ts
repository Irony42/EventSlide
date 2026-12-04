import type { Transport } from '../../http'
import type {
  FeedbackAskDecision,
  FeedbackSubmission,
  MyFeedbackDto,
  MyFeedbackState,
  SiteFeedbackDto,
  SiteFeedbackListDto,
  SiteFeedbackStatusPatch,
} from '../dto'
import { encode } from './shared'

// The hosts' feedback (spec 43): the account's own side, then the operator's.
export const feedbackApi = (transport: Transport) => ({
  /** Whether the box asks for feedback, the event the account is asked about, and its own feedback if given. */
  myFeedback: (signal?: AbortSignal): Promise<MyFeedbackState> =>
    transport.get('/api/me/feedback', undefined, signal),

  /** `201`, once per account: `409 feedback.alreadyGiven` after that. */
  submitFeedback: (submission: FeedbackSubmission): Promise<MyFeedbackDto> =>
    transport.post('/api/me/feedback', submission),

  /** "Plus tard" or "Non merci" on the card, `204`. */
  decideFeedbackAsk: (decision: FeedbackAskDecision): Promise<void> =>
    transport.put('/api/me/feedback/ask', decision),

  /** Takes back the agreement to publish. The feedback itself stays, for the operator's eyes only. */
  unpublishFeedback: (): Promise<MyFeedbackDto> =>
    transport.patch('/api/me/feedback', { publish: false }),

  /** Deletes the account's feedback, `204`. */
  deleteFeedback: (): Promise<void> => transport.del('/api/me/feedback'),

  /** The operator's list, newest first, 200 at most. */
  siteFeedback: (signal?: AbortSignal): Promise<SiteFeedbackListDto> =>
    transport.get('/api/site/feedback', undefined, signal),

  /** `published` only when the author agreed (`409 feedback.notPublishable`). */
  setSiteFeedbackStatus: (id: string, patch: SiteFeedbackStatusPatch): Promise<SiteFeedbackDto> =>
    transport.patch(`/api/site/feedback/${encode(id)}`, patch),

  /** Clears the trace of a withdrawn feedback once it is off the site, `204`. */
  deleteSiteFeedback: (id: string): Promise<void> =>
    transport.del(`/api/site/feedback/${encode(id)}`),
})
