import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ComponentType } from 'react'
import { renderWithProviders } from '../../../testing/renderWithProviders'
import { DEFAULT_CONSERVE_VARIANT } from '../../../lib/print/printDesigns'
import { DEFAULT_CARREAU_BORDER, DEFAULT_CARREAU_MOTIF } from '../../../lib/print/tiles'
import { PrintCard, type DesignProps } from './PrintCard'
import { Bocal } from './PrintInvitationBocal'
import { Carnet } from './PrintInvitationCarnet'
import { Cuvee } from './PrintInvitationCuvee'
import { Roneo } from './PrintInvitationRoneo'
import { Seyes } from './PrintInvitationNewDesigns'

const WITHOUT_INVITATION: DesignProps = {
  surface: 'paper',
  household: undefined,
  disc: 'fill',
  motif: DEFAULT_CARREAU_MOTIF,
  border: DEFAULT_CARREAU_BORDER,
  variant: DEFAULT_CONSERVE_VARIANT,
  texts: { title: 'Les 40 ans de Léa', tagline: '', note: null, date: null, table: null },
  qr: null,
  monogram: 'L',
  steps: false,
  photoUrl: null,
  focusX: 50,
  focusY: 50,
  joinCode: '',
  address: null,
}

afterEach(() => vi.restoreAllMocks())

describe('the designs that exist only as invitations', () => {
  it.each([
    ['Ronéo', Roneo, /Ronéo card needs its invitation/],
    ['Carnet de bal', Carnet, /Carnet de bal card needs its invitation/],
    ['Cuvée', Cuvee, /Cuvée card needs its invitation/],
    ['Bocal', Bocal, /Bocal card needs its invitation/],
    ['Cahier Seyès', Seyes, /Seyès card needs its invitation/],
  ] as [string, ComponentType<DesignProps>, RegExp][])(
    'refuses to draw %s without the invitation it is laid out for',
    (_name, Design, message) => {
      vi.spyOn(console, 'error').mockImplementation(() => undefined)
      expect(() => renderWithProviders(<Design {...WITHOUT_INVITATION} />)).toThrow(message)
    },
  )

  it('refuses a card of such a design that carries no invitation, and names the design', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    expect(() =>
      renderWithProviders(
        // @ts-expect-error an invitation-only design cannot be typed without its invitation: the guard is for what the types cannot see
        <PrintCard {...WITHOUT_INVITATION} design="roneo" qr={null} />,
      ),
    ).toThrow(/the design roneo exists only as an invitation/)
  })
})
