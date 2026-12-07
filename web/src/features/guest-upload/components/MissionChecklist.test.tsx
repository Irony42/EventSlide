import { describe, expect, it, vi } from 'vitest'
import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { fr } from '../../../lib/i18n/fr'
import { aGuestMission, renderWithProviders as render } from '../../../testing/renderWithProviders'

/** The list is folded under "Missions (n)"; most of these tests are about its rows, so they unfold it. */
const renderWithProviders: typeof render = (ui, options) => {
  const result = render(ui, options)
  document.querySelector('details')?.setAttribute('open', '')
  return result
}
import { MissionChecklist } from './MissionChecklist'

describe('MissionChecklist', () => {
  it('renders nothing when the host set no prompts, which is most events', () => {
    // The upload screen is then exactly the screen it was before this feature existed.
    renderWithProviders(<MissionChecklist missions={[]} selected={null} onToggle={vi.fn()} />)

    expect(screen.queryByRole('heading', { name: fr.upload.missionsTitle })).not.toBeInTheDocument()
    expect(screen.queryAllByRole('button')).toEqual([])
  })

  it('offers each prompt as something to press', async () => {
    renderWithProviders(
      <MissionChecklist
        missions={[
          aGuestMission({ id: 'm1', prompt: 'un selfie avec les mariés' }),
          aGuestMission({ id: 'm2', prompt: 'la pire figure de danse' }),
        ]}
        selected={null}
        onToggle={vi.fn()}
      />,
    )

    expect(screen.getByRole('button', { name: /un selfie avec les mariés/ })).toBeVisible()
    expect(screen.getByRole('button', { name: /la pire figure de danse/ })).toBeVisible()
  })

  it('chooses a prompt with one tap', async () => {
    const onToggle = vi.fn()
    renderWithProviders(
      <MissionChecklist
        missions={[aGuestMission({ id: 'm1', prompt: 'un selfie' })]}
        selected={null}
        onToggle={onToggle}
      />,
    )

    await userEvent.click(screen.getByRole('button', { name: /un selfie/ }))

    expect(onToggle).toHaveBeenCalledWith('m1')
  })

  it('reports the chosen prompt as pressed, so a screen reader hears the choice', () => {
    renderWithProviders(
      <MissionChecklist
        missions={[
          aGuestMission({ id: 'm1', prompt: 'un selfie' }),
          aGuestMission({ id: 'm2', prompt: 'la danse' }),
        ]}
        selected="m1"
        onToggle={vi.fn()}
      />,
    )

    expect(screen.getByRole('button', { name: /un selfie/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(screen.getByRole('button', { name: /la danse/ })).toHaveAttribute(
      'aria-pressed',
      'false',
    )
  })

  it('offers the same tap again to take the choice back', async () => {
    // A radio group has no "none of these", and adding one would be a thirteenth row
    // that says nothing.
    const onToggle = vi.fn()
    renderWithProviders(
      <MissionChecklist
        missions={[aGuestMission({ id: 'm1', prompt: 'un selfie' })]}
        selected="m1"
        onToggle={onToggle}
      />,
    )

    await userEvent.click(screen.getByRole('button', { name: /un selfie/ }))

    expect(onToggle).toHaveBeenCalledWith('m1')
  })

  it('says a prompt is done, in a word and not only in a colour', () => {
    renderWithProviders(
      <MissionChecklist
        missions={[aGuestMission({ id: 'm1', prompt: 'un selfie', scope: 'guest', done: true })]}
        selected={null}
        onToggle={vi.fn()}
      />,
    )

    expect(screen.getByRole('button', { name: /un selfie/ })).toHaveTextContent(
      fr.upload.missionDone,
    )
  })

  it('says a once-for-the-evening prompt somebody else answered in different words', () => {
    // Without the second wording, a row the guest never touched simply reads as a bug.
    renderWithProviders(
      <MissionChecklist
        missions={[
          aGuestMission({ id: 'm1', prompt: 'la première danse', scope: 'event', done: true }),
        ]}
        selected={null}
        onToggle={vi.fn()}
      />,
    )

    const row = screen.getByRole('button', { name: /la première danse/ })
    expect(row).toHaveTextContent(fr.upload.missionDoneByRoom)
    expect(row).not.toHaveTextContent(fr.upload.missionDone)
  })

  it('carries the done state in the accessible name, not only in the subtree', async () => {
    // The guard for what review found: an `aria-label` naming only the prompt sat here
    // and overrode the content, so a screen-reader user heard the identical sentence for
    // an answered prompt and an open one — while the assertion above, which reads the DOM
    // subtree, passed. `getByRole` matches on the accessible name, so this fails if the
    // label ever comes back.
    renderWithProviders(
      <MissionChecklist
        missions={[
          aGuestMission({ id: 'm1', prompt: 'un selfie', done: true }),
          aGuestMission({ id: 'm2', prompt: 'la danse', done: false }),
        ]}
        selected={null}
        onToggle={vi.fn()}
      />,
    )

    // A pattern rather than the exact string: how an accessible name joins two adjacent
    // spans is jsdom's business and differs from a real browser's. What the rule says is
    // that both the prompt and the state are *in* it.
    expect(
      screen.getByRole('button', { name: new RegExp(`un selfie.*${fr.upload.missionDone}`) }),
    ).toBeVisible()
    expect(screen.getByRole('button', { name: 'la danse' })).toBeVisible()
  })

  it('leaves a done prompt pressable, because a guest may have a better photograph', async () => {
    const onToggle = vi.fn()
    renderWithProviders(
      <MissionChecklist
        missions={[aGuestMission({ id: 'm1', prompt: 'un selfie', done: true })]}
        selected={null}
        onToggle={onToggle}
      />,
    )

    await userEvent.click(screen.getByRole('button', { name: /un selfie/ }))

    expect(onToggle).toHaveBeenCalledWith('m1')
  })

  it('renders a prompt as text, never as markup', () => {
    renderWithProviders(
      <MissionChecklist
        missions={[aGuestMission({ prompt: '<b>gras</b>' })]}
        selected={null}
        onToggle={vi.fn()}
      />,
    )

    const row = screen.getByRole('button', { name: /gras/ })
    expect(row).toHaveTextContent('<b>gras</b>')
    expect(row.querySelector('b')).toBeNull()
  })
})

describe('MissionChecklist, folded (UX pass 07/12, G10)', () => {
  it('is one line until opened, with the count, and the prompts hidden', () => {
    render(
      <MissionChecklist
        missions={[aGuestMission({ id: 'a', prompt: 'Un selfie' }), aGuestMission({ id: 'b' })]}
        selected={null}
        onToggle={vi.fn()}
      />,
    )

    expect(screen.getByRole('heading', { name: /Missions\s*\(2\)/ })).toBeVisible()
    expect(screen.getByText('Un selfie')).not.toBeVisible()
  })

  it('says on the folded line which prompt the next photo is filed under, and marks the row in a word', () => {
    render(
      <MissionChecklist
        missions={[aGuestMission({ id: 'a', prompt: 'Un selfie' })]}
        selected="a"
        onToggle={vi.fn()}
      />,
    )

    const summary = document.querySelector('summary') as HTMLElement
    expect(within(summary).getByText('Un selfie')).toBeVisible()
    expect(screen.getByText(fr.upload.missionChosen)).toBeInTheDocument()
  })
})
