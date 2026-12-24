import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ApiError } from '../../lib/http'
import { fr } from '../../lib/i18n/fr'
import { forgetEditToken } from '../../lib/rsvp/rsvpDevice'
import { aGuestRsvpPage, fakeApi, renderWithProviders } from '../../testing/renderWithProviders'
import { GuestRsvpBlock } from './GuestRsvpBlock'

/**
 * Where a refusal of the reply is shown (spec 55, 3.11): under the question it is about, with the
 * screen and the focus on it. A refusal that is about no question stays by the send button.
 */

const TOKEN = '7QX0M4TZ2KD9WB3H'
const t = fr.rsvp.guest

const page = aGuestRsvpPage({
  form: {
    ...aGuestRsvpPage().form,
    companionNames: true,
    moments: [{ id: 'aaaaaaaa', label: 'Brunch' }],
    questions: [{ id: 'bbbbbbbb', label: 'Navette ?', kind: 'text' }],
  },
})

const answering = async (code: string | null) => {
  const user = userEvent.setup()
  const guestRsvpCreate = vi.fn(async () => {
    throw new ApiError(400, code ?? 'rsvp.closed')
  })
  renderWithProviders(<GuestRsvpBlock rsvp={page} token={TOKEN} locale="fr" />, {
    api: fakeApi({ guestRsvpCreate }),
  })
  await user.click(screen.getByRole('button', { name: t.yes }))
  return { user, guestRsvpCreate }
}

const fill = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.type(screen.getByLabelText(new RegExp(t.nameLabel)), 'Léa Martin')
  await user.click(screen.getByRole('checkbox', { name: 'Brunch' }))
  await user.click(screen.getByRole('button', { name: `${t.more} · ${t.adults}` }))
  await user.click(screen.getByRole('button', { name: t.send }))
}

const under = (field: string): HTMLElement => {
  const box = document.querySelector<HTMLElement>(`[data-field="${field}"]`)
  if (box === null) throw new Error(`no field ${field}`)
  return box
}

beforeEach(() => {
  window.localStorage.clear()
  window.history.replaceState(null, '', '/')
  forgetEditToken(TOKEN)
  Element.prototype.scrollIntoView = vi.fn()
})

afterEach(() => {
  vi.restoreAllMocks()
  Reflect.deleteProperty(Element.prototype, 'scrollIntoView')
})

describe('a refusal about one question (spec 55, 3.11)', () => {
  it.each([
    ['rsvp.nameInvalid', 'name'],
    ['rsvp.nameTooLong', 'name'],
    ['rsvp.partyTooBig', 'party'],
    ['rsvp.adultsRequired', 'party'],
    ['rsvp.countInvalid', 'party'],
    ['rsvp.momentsInvalid', 'moments'],
    ['rsvp.companionTooLong', 'people'],
    ['rsvp.companionsTooMany', 'people'],
    ['rsvp.companionsInvalid', 'people'],
    ['rsvp.mealsInvalid', 'people'],
    ['rsvp.mealsTooMany', 'people'],
    ['rsvp.dietTooLong', 'diet'],
    ['rsvp.dietInvalid', 'diet'],
    ['rsvp.answerTooLong', 'questions'],
    ['rsvp.answersInvalid', 'questions'],
    ['rsvp.messageTooLong', 'message'],
    ['rsvp.messageTooManyLines', 'message'],
    ['rsvp.messageInvalid', 'message'],
  ])('says %s under the %s question and goes to it', async (code, field) => {
    const { user } = await answering(code)

    await fill(user)

    const alert = await screen.findByRole('alert')
    expect(under(field)).toContainElement(alert)
    expect(alert.textContent).not.toBe('')
    expect(screen.getAllByRole('alert')).toHaveLength(1)
    await waitFor(() =>
      expect(under(field)).toContainElement(document.activeElement as HTMLElement),
    )
    expect(under(field).scrollIntoView).toHaveBeenCalledWith({ block: 'center' })
  })

  it('marks the control invalid and ties the sentence to it', async () => {
    const { user } = await answering('rsvp.nameTooLong')

    await fill(user)

    const name = screen.getByLabelText(new RegExp(t.nameLabel))
    await waitFor(() => expect(name).toHaveFocus())
    expect(name).toHaveAttribute('aria-invalid', 'true')
    expect(name.getAttribute('aria-describedby')).toContain((await screen.findByRole('alert')).id)
  })

  it('goes back to the empty name each time it is sent, without asking the server', async () => {
    const { user, guestRsvpCreate } = await answering(null)
    const name = screen.getByLabelText(new RegExp(t.nameLabel))

    await user.click(screen.getByRole('button', { name: t.send }))
    await waitFor(() => expect(name).toHaveFocus())
    await user.click(screen.getByRole('button', { name: t.send }))

    await waitFor(() => expect(name).toHaveFocus())
    expect(under('name')).toHaveTextContent(fr.errors['rsvp.nameEmpty'] as string)
    expect(guestRsvpCreate).not.toHaveBeenCalled()
  })

  it.each([
    'rsvp.closed',
    'rsvp.off',
    'rsvp.tooMany',
    'rsvp.mealNotOffered',
    'rsvp.answerNotAnOption',
    // Something was ticked: the page is stale, not the guest forgetful.
    'rsvp.momentsRequired',
  ])('keeps %s by the send button', async (code) => {
    const { user } = await answering(code)

    await fill(user)

    const alert = await screen.findByRole('alert')
    expect(alert.closest('[data-field]')).toBeNull()
    const send = screen.getByRole('button', { name: t.send })
    expect(within(send.closest('form') as HTMLElement).getByRole('alert')).toBe(alert)
  })

  it('keeps a refusal by the button when its question is not on the screen', async () => {
    const { user } = await answering('rsvp.dietTooLong')
    await user.click(screen.getByRole('button', { name: t.no }))

    await user.type(screen.getByLabelText(new RegExp(t.nameLabel)), 'Léa Martin')
    await user.click(screen.getByRole('button', { name: t.send }))

    expect((await screen.findByRole('alert')).closest('[data-field]')).toBeNull()
  })
})
