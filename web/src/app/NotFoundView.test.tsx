import { describe, expect, it } from 'vitest'
import { screen } from '@testing-library/react'
import { fr } from '../lib/i18n/fr'
import { classesOf, cls } from '../testing/classesOf'
import { fakeApi, renderWithProviders } from '../testing/renderWithProviders'
import { HostNotFoundView, NotFoundView } from './NotFoundView'
import styles from './NotFoundView.module.css'

describe('the 404 views', () => {
  it.each([
    ['guest', <NotFoundView key="g" />],
    ['host', <HostNotFoundView key="h" />],
  ])('keeps the %s 404 to the one-column width of the other public pages', async (_who, view) => {
    renderWithProviders(view, { api: fakeApi() })

    const heading = await screen.findByRole('heading', { level: 1, name: fr.shell.notFoundTitle })

    expect(classesOf(heading.parentElement)).toContain(cls(styles, 'card'))
  })
})
