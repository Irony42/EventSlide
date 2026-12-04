import { act, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fr } from '../../../lib/i18n/fr'
import { aWallMission } from '../../../testing/renderWithProviders'
import { MISSION_TURN_MS } from '../hooks/useMissionTurn'
import { WallMissionTurn } from './WallMissionTurn'

/** The mission of the moment, inside the invitation (the missions' place, 03/12). */
describe('WallMissionTurn', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  const three = [
    aWallMission({ id: 'm1', prompt: 'un selfie avec les mariés' }),
    aWallMission({ id: 'm2', prompt: 'la première danse', scope: 'event', achieved: true }),
    aWallMission({
      id: 'm3',
      prompt: 'la table au complet',
      achieved: true,
      completedByGuests: 12,
    }),
  ]

  const turn = () => screen.getByTestId('wall-mission-turn')

  it('renders nothing when the host set no prompts', () => {
    const { container } = render(<WallMissionTurn missions={[]} />)

    expect(container).toBeEmptyDOMElement()
  })

  it('shows the first prompt, which one of how many, and that it is the room’s turn', () => {
    render(<WallMissionTurn missions={three} />)

    expect(turn()).toHaveTextContent(fr.wall.missionTurn(1, 3))
    expect(turn()).toHaveTextContent('un selfie avec les mariés')
    expect(turn()).toHaveTextContent(fr.wall.missionYours)
    expect(turn()).toHaveAttribute('data-mission-answered', 'false')
  })

  it('turns to the next prompt on its clock, in the host’s order, and comes back round', () => {
    render(<WallMissionTurn missions={three} />)

    act(() => vi.advanceTimersByTime(MISSION_TURN_MS))
    expect(turn()).toHaveTextContent(fr.wall.missionTurn(2, 3))
    expect(turn()).toHaveTextContent('la première danse')

    act(() => vi.advanceTimersByTime(MISSION_TURN_MS * 2))
    expect(turn()).toHaveTextContent(fr.wall.missionTurn(1, 3))
    expect(turn()).toHaveTextContent('un selfie avec les mariés')
  })

  it('holds a prompt for its whole turn, not less', () => {
    render(<WallMissionTurn missions={three} />)

    act(() => vi.advanceTimersByTime(MISSION_TURN_MS - 1))

    expect(turn()).toHaveTextContent('un selfie avec les mariés')
  })

  it('says a once-for-the-evening prompt is done with the word, a per-guest one with the count', () => {
    render(<WallMissionTurn missions={three} />)

    act(() => vi.advanceTimersByTime(MISSION_TURN_MS))
    expect(turn()).toHaveTextContent(fr.wall.missionDone)
    expect(turn()).toHaveAttribute('data-mission-answered', 'true')

    act(() => vi.advanceTimersByTime(MISSION_TURN_MS))
    expect(turn()).toHaveTextContent(fr.wall.missionGuests(12))
  })

  it('never turns a single prompt', () => {
    render(<WallMissionTurn missions={[three[0] ?? aWallMission()]} />)

    act(() => vi.advanceTimersByTime(MISSION_TURN_MS * 5))

    expect(turn()).toHaveTextContent(fr.wall.missionTurn(1, 1))
  })

  it('stays in range when the host deletes prompts while the list is turning', () => {
    const { rerender } = render(<WallMissionTurn missions={three} />)
    act(() => vi.advanceTimersByTime(MISSION_TURN_MS * 2))
    expect(turn()).toHaveTextContent('la table au complet')

    rerender(<WallMissionTurn missions={three.slice(0, 2)} />)

    expect(turn()).toHaveTextContent(fr.wall.missionTurn(1, 2))
  })
})
