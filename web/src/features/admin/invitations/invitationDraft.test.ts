import { describe, expect, it } from 'vitest'
import { aGuestInviteHost } from '../../../testing/renderWithProviders'
import { draftInvite } from './invitationDraft'
import type { InvitationForm } from './invitationFormModel'

const SAVED = aGuestInviteHost({ enabled: true })

const FORM: InvitationForm = {
  title: 'Nouveau titre',
  venueName: 'Ailleurs',
  address: '',
  message: 'Un autre mot',
  language: 'en',
  practicalInfo: [],
  addressAfterReply: false,
}

describe('draftInvite', () => {
  it('lays what is typed over the saved invitation, and keeps the link and the switch', () => {
    const draft = draftInvite(SAVED, FORM)

    expect(draft).toMatchObject({
      title: 'Nouveau titre',
      venueName: 'Ailleurs',
      address: null,
      message: 'Un autre mot',
      language: 'en',
      url: SAVED.url,
      enabled: true,
    })
  })

  it('keeps the saved date: it is not typed here (spec 54)', () => {
    const saved = { ...SAVED, endsAt: '2027-12-12T01:00:00.000Z' }
    const draft = draftInvite(saved, FORM)

    expect([draft.startsAt, draft.endsAt, draft.timeZone]).toEqual([
      saved.startsAt,
      saved.endsAt,
      saved.timeZone,
    ])
  })
})
