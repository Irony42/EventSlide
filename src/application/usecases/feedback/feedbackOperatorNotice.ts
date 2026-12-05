import {
  feedbackConsoleLink,
  feedbackReceivedMail,
  feedbackWithdrawnMail,
} from '../../../domain/mail/feedbackMails'
import type { HostFeedback } from '../../../domain/feedback/hostFeedback'
import type { OutgoingMail } from '../../../domain/mail/outgoingMail'
import type { EmailAddress } from '../../../domain/users/emailAddress'
import type { ClientRepository } from '../../ports/clientRepository'
import type { Logger } from '../../ports/logger'
import type { Mailer } from '../../ports/mailer'

/**
 * What tells the operator of a feedback (spec 43, section 4.1): a new one, and a published one taken back. **Never
 * rejects, never blocks what it is told about**: a box with no relay or no `FEEDBACK_NOTIFY_EMAIL` says nothing, a
 * refusal of the relay is logged by its code.
 */
export interface FeedbackOperatorNotice {
  received(feedback: HostFeedback): Promise<void>
  /** A feedback that was published is no longer to be: it must come off the site. */
  withdrawn(feedbackId: string): Promise<void>
}

export interface FeedbackOperatorNoticeDeps {
  readonly mailer: Mailer
  /** `FEEDBACK_NOTIFY_EMAIL`, or `null`: nobody to write to. */
  readonly to: EmailAddress | null
  readonly clients: Pick<ClientRepository, 'findById'>
  readonly publicUrl: string
  readonly logger: Logger
}

export const makeFeedbackOperatorNotice = ({
  mailer,
  to,
  clients,
  publicUrl,
  logger,
}: FeedbackOperatorNoticeDeps): FeedbackOperatorNotice => {
  const link = feedbackConsoleLink(publicUrl)

  const send = async (build: (to: EmailAddress) => OutgoingMail) => {
    try {
      if (to === null || !mailer.canDeliver) return
      const sent = await mailer.send(build(to))
      if (!sent.ok) logger.warn('a feedback notice was not sent', { code: sent.error.code })
    } catch (error) {
      logger.error('a feedback notice failed', {
        error: error instanceof Error ? error.name : 'unknown',
      })
    }
  }

  return {
    received: async (feedback) => {
      let clientName: string | null = null
      try {
        clientName = (await clients.findById(feedback.clientId))?.name.value ?? null
      } catch {
        // The mail is worth sending without the name.
      }
      await send((address) =>
        feedbackReceivedMail({
          to: address,
          rating: feedback.rating,
          text: feedback.text,
          locale: feedback.locale,
          publish: feedback.publish,
          signatureName: feedback.signatureName,
          occasion: feedback.occasion,
          clientName,
          link,
        }),
      )
    },
    withdrawn: (feedbackId) =>
      send((address) => feedbackWithdrawnMail({ to: address, id: feedbackId, link })),
  }
}
