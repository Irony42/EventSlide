import type { UserId } from '../../domain/shared/ids'
import { OWNER } from './galleryWorld'
import { FakeAuditLog } from './fakeAuditLog'
import type { GuestAlbumMails } from '../usecases/guestMail/albumGuestMails'

/** The album mails of a box that writes to nobody (spec 45, G7): what a test of the link alone wires. */
export const noAlbumMails: Pick<GuestAlbumMails, 'plan' | 'forecast' | 'busy'> = {
  plan: async () => ({
    count: 0,
    busy: false,
    degraded: false,
    start: () => undefined,
    release: () => undefined,
  }),
  busy: () => false,
  forecast: async () => ({ audience: 0, round: null }),
}

/** What `createShareLink` asks beside its ports when the test is not about the guests' mail. */
export const albumMailDeps = (...accounts: readonly UserId[]) => ({
  audit: new FakeAuditLog().withAccounts(OWNER, ...accounts),
  albumMails: noAlbumMails,
  publicUrl: 'https://app.example.test',
})
