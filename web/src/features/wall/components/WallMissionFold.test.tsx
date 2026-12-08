import { createRef } from 'react'
import { screen, waitFor } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { fr } from '../../../lib/i18n/fr'
import { aWallMission, renderWithProviders } from '../../../testing/renderWithProviders'
import { WallMissionFold } from './WallMissionFold'

const missions = [
  aWallMission({ id: 'm-1', prompt: 'une photo des mariés' }),
  aWallMission({ id: 'm-2', prompt: 'une photo du gâteau' }),
]

describe('WallMissionFold', () => {
  it('keeps both shapes mounted, so a change of place is a movement and not a cut', () => {
    renderWithProviders(
      <WallMissionFold missions={missions} place="folded" probeRef={createRef()} />,
    )

    expect(screen.getByRole('heading', { name: fr.wall.missionsTitle })).toBeInTheDocument()
    expect(screen.getByTestId('wall-mission-folded')).toHaveTextContent('une photo des mariés')
  })

  it('says which place it is in, for the stylesheet to show one shape and fold the other away', () => {
    const { rerender } = renderWithProviders(
      <WallMissionFold missions={missions} place="wings" probeRef={createRef()} />,
    )
    const fold = screen.getByTestId('wall-mission-fold')
    expect(fold).toHaveAttribute('data-mission-place', 'wings')

    rerender(<WallMissionFold missions={missions} place="folded" probeRef={createRef()} />)

    expect(fold).toHaveAttribute('data-mission-place', 'folded')
  })

  it('names every prompt once to the accessibility tree: the folded card is a picture of the list', () => {
    renderWithProviders(
      <WallMissionFold missions={missions} place="folded" probeRef={createRef()} />,
    )

    expect(screen.getByTestId('wall-mission-folded')).toHaveAttribute('aria-hidden', 'true')
    expect(screen.getAllByRole('listitem')).toHaveLength(2)
  })

  it('moves only from its second frame, so the wall opens on its place rather than travelling to it', async () => {
    renderWithProviders(
      <WallMissionFold missions={missions} place="folded" probeRef={createRef()} />,
    )
    const fold = screen.getByTestId('wall-mission-fold')

    expect(fold).not.toHaveAttribute('data-motion')
    await waitFor(() => expect(fold).toHaveAttribute('data-motion', 'on'))
  })

  it('hands its ruler to the measure', () => {
    const probe = createRef<HTMLSpanElement>()
    renderWithProviders(<WallMissionFold missions={missions} place="wings" probeRef={probe} />)

    expect(probe.current).not.toBeNull()
    expect(probe.current).toHaveAttribute('aria-hidden', 'true')
  })
})
