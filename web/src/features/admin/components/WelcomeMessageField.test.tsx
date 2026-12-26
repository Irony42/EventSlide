import { describe, expect, it, vi } from 'vitest'
import { fireEvent, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { fr } from '../../../lib/i18n/fr'
import { renderWithProviders } from '../../../testing/renderWithProviders'
import { WelcomeMessageField } from './WelcomeMessageField'

describe('WelcomeMessageField', () => {
  it('counts code points against the ceiling, so an emoji counts once', () => {
    renderWithProviders(
      <WelcomeMessageField
        value={String.fromCodePoint(0x1f389) + 'ab'}
        onChange={() => {}}
        disabled={false}
      />,
    )

    expect(screen.getByText('3 / 280')).toBeVisible()
  })

  it('links the counter to the field for assistive technology', () => {
    renderWithProviders(<WelcomeMessageField value="Salut" onChange={() => {}} disabled={false} />)

    const field = screen.getByLabelText(new RegExp(fr.admin.welcomeMessage))
    const counter = screen.getByText('5 / 280')
    expect(field.getAttribute('aria-describedby')).toContain(counter.id)
  })

  it('sends null when the host clears the message', async () => {
    const onChange = vi.fn()
    renderWithProviders(<WelcomeMessageField value="Salut" onChange={onChange} disabled={false} />)

    await userEvent.click(screen.getByRole('button', { name: fr.admin.welcomeMessageClear }))

    expect(onChange).toHaveBeenCalledWith(null)
  })

  it('hands the text over when the host leaves the field, not on every key', async () => {
    const onChange = vi.fn()
    renderWithProviders(<WelcomeMessageField value={null} onChange={onChange} disabled={false} />)

    await userEvent.type(screen.getByLabelText(new RegExp(fr.admin.welcomeMessage)), 'Bienvenue')
    expect(onChange).not.toHaveBeenCalled()

    await userEvent.tab()
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith('Bienvenue')
  })

  it('hands nothing over when the host leaves the field unchanged', async () => {
    const onChange = vi.fn()
    renderWithProviders(<WelcomeMessageField value="Salut" onChange={onChange} disabled={false} />)

    await userEvent.click(screen.getByLabelText(new RegExp(fr.admin.welcomeMessage)))
    await userEvent.tab()

    expect(onChange).not.toHaveBeenCalled()
  })

  it('keeps what the host typed until the event holds something new', async () => {
    const { rerender } = renderWithProviders(
      <WelcomeMessageField value="Salut" onChange={() => {}} disabled={false} />,
    )
    const field = screen.getByLabelText(new RegExp(fr.admin.welcomeMessage))
    await userEvent.type(field, ' à tous')

    // The same value again, as after a refused save: the typing stays.
    rerender(<WelcomeMessageField value="Salut" onChange={() => {}} disabled={false} />)
    expect(field).toHaveValue('Salut à tous')

    // Once the host has left the field, a new value from the server replaces it.
    await userEvent.tab()
    rerender(<WelcomeMessageField value="Bonsoir" onChange={() => {}} disabled={false} />)
    expect(field).toHaveValue('Bonsoir')
  })

  it('never replaces the text under the cursor with a value that arrives while the host types', async () => {
    const onChange = vi.fn()
    const { rerender } = renderWithProviders(
      <WelcomeMessageField value={null} onChange={onChange} disabled={false} />,
    )
    const field = screen.getByLabelText(new RegExp(fr.admin.welcomeMessage))
    await userEvent.type(field, 'A')
    await userEvent.tab()
    expect(onChange).toHaveBeenLastCalledWith('A')

    // Back in the field before the save is answered; the answer (or a re-read) arrives mid-typing.
    await userEvent.type(field, 'B')
    rerender(<WelcomeMessageField value="A" onChange={onChange} disabled={false} />)
    expect(field).toHaveValue('AB')

    // Leaving the field sends what the host typed, not the value that came in meanwhile.
    await userEvent.tab()
    expect(onChange).toHaveBeenLastCalledWith('AB')
    expect(field).toHaveValue('AB')
  })

  it('hands over what was typed when it is taken off the screen, as Back does', async () => {
    const onChange = vi.fn()
    const view = renderWithProviders(
      <WelcomeMessageField value={null} onChange={onChange} disabled={false} />,
    )
    await userEvent.type(screen.getByLabelText(new RegExp(fr.admin.welcomeMessage)), 'Salut')
    expect(onChange).not.toHaveBeenCalled()

    view.unmount()

    expect(onChange.mock.calls).toEqual([['Salut']])
  })

  it('hands nothing over twice when the field was left before the page', async () => {
    const onChange = vi.fn()
    const view = renderWithProviders(
      <WelcomeMessageField value={null} onChange={onChange} disabled={false} />,
    )
    await userEvent.type(screen.getByLabelText(new RegExp(fr.admin.welcomeMessage)), 'Salut')
    await userEvent.tab()

    view.unmount()

    expect(onChange).toHaveBeenCalledTimes(1)
  })

  it('asks before a reload for as long as the event does not hold the text', async () => {
    const asked = () => !fireEvent(window, new Event('beforeunload', { cancelable: true }))
    const { rerender } = renderWithProviders(
      <WelcomeMessageField value={null} onChange={() => {}} disabled={false} />,
    )
    expect(asked()).toBe(false)

    await userEvent.type(screen.getByLabelText(new RegExp(fr.admin.welcomeMessage)), 'Salut ')
    expect(asked()).toBe(true)
    await userEvent.tab()
    expect(asked()).toBe(true)

    rerender(<WelcomeMessageField value="Salut" onChange={() => {}} disabled={false} />)
    expect(asked()).toBe(false)
  })

  it('offers no clear button when there is nothing to clear', () => {
    renderWithProviders(<WelcomeMessageField value={null} onChange={() => {}} disabled={false} />)

    expect(screen.queryByRole('button', { name: fr.admin.welcomeMessageClear })).toBeNull()
  })

  it('is read-only on an event that can no longer be changed', () => {
    renderWithProviders(<WelcomeMessageField value="Salut" onChange={() => {}} disabled />)

    expect(screen.getByLabelText(new RegExp(fr.admin.welcomeMessage))).toBeDisabled()
  })
})
