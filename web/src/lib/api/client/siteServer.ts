import type { Transport } from '../../http'
import type { SiteServerDto } from '../dto'

/** The operator's server monitor (spec 44, track S): one reading of the box, read again every ten seconds by the page. */
export const siteServerApi = (transport: Transport) => ({
  siteServer: (signal?: AbortSignal): Promise<SiteServerDto> =>
    transport.get('/api/site/server', {}, signal),
})
