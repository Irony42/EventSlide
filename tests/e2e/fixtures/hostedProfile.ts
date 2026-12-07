/**
 * The product settings of the hosted instance: the part of its `.env` that changes what a host
 * sees and may do, copied from the infrastructure's `deploy/.env.template`. No secret, no address,
 * no rate limit: those change nothing a page offers.
 *
 * **Why a spec needs them all at once.** The shared server is the stock one (`childEnvironment.ts`
 * states it from nothing), so a form that offers what the hosted box refuses is green everywhere
 * but in production. That is what happened: from the first hosted boot (29/10/2026) to 3.21.2 the
 * new-event form offered an « Adresse » that `ALLOW_CUSTOM_SLUGS=false` answers with
 * `400 event.customSlugNotAllowed`, and on 06/12 a host who had just signed up tried nine times and
 * left without an event. `HOSTED` (`operatorFactor.ts`) carried only the console and its second
 * factor, so the signup specs, which say they run "on the hosted configuration", never met it.
 *
 * Keep it in step with the template: a product setting the hosted box changes belongs here.
 */
export const HOSTED_PROFILE = {
  SITE_ADMIN: 'on',
  EVENT_CREATION: 'clientMembers',
  EVENT_SLUG_SUFFIX: 'random',
  ALLOW_CUSTOM_SLUGS: 'false',
  JOIN_CODE_LENGTH: '8',
  OPERATOR_RESET_LINKS: 'mailOnly',
  DEFAULT_EVENT_QUOTA_BYTES: '5000000000',
  MAX_EVENT_QUOTA_BYTES: '5000000000',
  NEW_CLIENT_MAX_EVENTS: '1',
  NEW_CLIENT_MAX_EVENTS_PER_PERIOD: '6',
  NEW_CLIENT_MAX_TOTAL_BYTES: '5000000000',
  NEW_CLIENT_MAX_EVENT_QUOTA_BYTES: '5000000000',
  NEW_CLIENT_MAX_LIVE_DAYS: '30',
  NEW_CLIENT_MAX_RETENTION_DAYS: '30',
  NEW_CLIENT_CLIPS_ALLOWED: 'true',
} as const
