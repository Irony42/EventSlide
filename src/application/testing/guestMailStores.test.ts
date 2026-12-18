import { guestMailStoresContract } from './contracts/guestMailStoresContract'
import { FakeGuestContactRepository } from './fakeGuestContactRepository'
import { FakeGuestMailLedger } from './fakeGuestMailLedger'
import { FakeGuestMailThrottle } from './fakeGuestMailThrottle'
import { FakeGuestRsvpRepository } from './fakeGuestRsvpRepository'

guestMailStoresContract('fake', async () => {
  const contacts = new FakeGuestContactRepository()
  const counts = new Map<string, number>()
  const ledger = new FakeGuestMailLedger()
    .withContacts(contacts)
    .withUnsentSink((eventId, n) => void counts.set(eventId, (counts.get(eventId) ?? 0) + n))
  return {
    rsvps: new FakeGuestRsvpRepository({ contacts, mailLedger: ledger }),
    contacts,
    ledger,
    throttle: new FakeGuestMailThrottle(),
    onReply: (eventId, rsvpId) => void ledger.withReplies({ rsvpId, eventId }),
    unsent: async (eventId) => counts.get(eventId) ?? 0,
  }
})
