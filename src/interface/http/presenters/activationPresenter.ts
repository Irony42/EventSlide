import type { ActivationFunnel } from '../../../application/usecases/site/getActivationFunnel'
import type { SiteActivationDto } from './dto'

export const toSiteActivationDto = (funnel: ActivationFunnel): SiteActivationDto => ({
  period: funnel.period,
  since: funnel.since === null ? null : funnel.since.toISOString(),
  asOf: funnel.asOf.toISOString(),
  finishedMinPhotos: funnel.finishedMinPhotos,
  accounts: { created: funnel.accounts.created, withEvent: funnel.accounts.withEvent },
  events: {
    created: funnel.events.created,
    withGuestPhoto: funnel.events.withGuestPhoto,
    finished: funnel.events.finished,
    shared: funnel.events.shared,
  },
})
