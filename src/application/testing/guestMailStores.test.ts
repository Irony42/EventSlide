import { guestMailStoresContract } from './contracts/guestMailStoresContract'
import { FakeGuestContactRepository } from './fakeGuestContactRepository'
import { FakeGuestMailLedger } from './fakeGuestMailLedger'
import { FakeGuestMailThrottle } from './fakeGuestMailThrottle'
import { FakeGuestRsvpRepository } from './fakeGuestRsvpRepository'

guestMailStoresContract('fake', async () => {
  const contacts = new FakeGuestContactRepository()
  const ledger = new FakeGuestMailLedger().withContacts(contacts)
  return {
    rsvps: new FakeGuestRsvpRepository({ contacts, mailLedger: ledger }),
    contacts,
    ledger,
    throttle: new FakeGuestMailThrottle(),
    onReply: (eventId, rsvpId) => void ledger.withReplies({ rsvpId, eventId }),
  }
})
