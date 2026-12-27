import { describe, expect, it, vi } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ApiError } from '../../lib/http'
import { fr } from '../../lib/i18n/fr'
import {
  aMission,
  anEventDto,
  eventSettings,
  fakeApi,
  renderWithProviders,
} from '../../testing/renderWithProviders'
import { missionIdeas, type MISSION_OCCASIONS } from './missions/missionIdeas'
import { DEFAULT_EVENT_THEME } from '../../design-system/eventTheme'
import type { Locale } from '../../lib/i18n/locale'
import type { EventStatus, ThemeAmbiance } from '../../lib/api/dto'
import { MissionsPanel } from './MissionsPanel'
import type { Api, MissionInput } from '../../lib/api/client'
import type { MissionDto } from '../../lib/api/dto'

const SLUG = 'camille-et-sacha'

const withMissions = (...missions: readonly MissionDto[]): Partial<Api> => ({
  listMissions: vi.fn(async () => ({ items: missions })),
})

const render = (
  api: Api,
  look: {
    readonly wallLanguage?: Locale
    readonly ambiance?: ThemeAmbiance
    readonly ui?: Locale
    readonly status?: EventStatus
  } = {},
) =>
  renderWithProviders(
    <MissionsPanel
      event={anEventDto({
        slug: SLUG,
        status: look.status ?? 'live',
        settings: eventSettings({
          wallLanguage: look.wallLanguage ?? 'fr',
          theme: { ...DEFAULT_EVENT_THEME, ambiance: look.ambiance ?? 'eventslide' },
        }),
      })}
    />,
    { api, locale: look.ui ?? 'fr' },
  )

const type = async (label: string, value: string): Promise<void> => {
  const field = screen.getByLabelText(label)
  await userEvent.clear(field)
  await userEvent.type(field, value)
}

describe('MissionsPanel', () => {
  it('says the list is empty rather than showing nothing at all', async () => {
    render(fakeApi())

    expect(await screen.findByText(fr.admin.missionsEmpty)).toBeVisible()
  })

  it('lists the prompts the host set, with how the room is answering each', async () => {
    render(
      fakeApi(
        withMissions(
          aMission({
            id: 'm1',
            prompt: 'un selfie avec les mariés',
            achieved: true,
            publishedPhotos: 17,
            completedByGuests: 12,
          }),
        ),
      ),
    )

    const row = await screen.findByRole('listitem')
    expect(row).toHaveTextContent('un selfie avec les mariés')
    expect(row).toHaveTextContent(fr.admin.missionAnswered(17, 12))
  })

  it('says a prompt is unanswered rather than printing zeroes', async () => {
    render(fakeApi(withMissions(aMission({ prompt: 'un selfie', achieved: false }))))

    expect(await screen.findByText(fr.admin.missionUnanswered)).toBeVisible()
  })

  it('names which prompt is asked of each guest and which is asked once', async () => {
    render(
      fakeApi(
        withMissions(
          aMission({ id: 'm1', prompt: 'un selfie', scope: 'guest' }),
          aMission({ id: 'm2', prompt: 'la première danse', scope: 'event' }),
        ),
      ),
    )

    const rows = await screen.findAllByRole('listitem')
    expect(rows[0]).toHaveTextContent(fr.admin.missionScopeGuest)
    expect(rows[1]).toHaveTextContent(fr.admin.missionScopeEvent)
  })

  it('adds a prompt and reloads the list', async () => {
    const listMissions = vi.fn(async () => ({ items: [] as readonly MissionDto[] }))
    const api = fakeApi({ listMissions, createMission: vi.fn(async () => aMission()) })
    render(api)
    await screen.findByText(fr.admin.missionsEmpty)

    await type(fr.admin.missionPrompt, 'quelqu’un qui pleure')
    await userEvent.click(screen.getByRole('button', { name: fr.admin.missionAdd }))

    await waitFor(() =>
      expect(api.createMission).toHaveBeenCalledWith(SLUG, {
        prompt: 'quelqu’un qui pleure',
        scope: 'guest',
      }),
    )
    await waitFor(() => expect(listMissions).toHaveBeenCalledTimes(2))
  })

  it('sends the scope the host chose', async () => {
    const api = fakeApi({ createMission: vi.fn(async () => aMission()) })
    render(api)
    await screen.findByText(fr.admin.missionsEmpty)

    await type(fr.admin.missionPrompt, 'la première danse')
    await userEvent.selectOptions(
      screen.getByLabelText(fr.admin.missionScope),
      fr.admin.missionScopeEvent,
    )
    await userEvent.click(screen.getByRole('button', { name: fr.admin.missionAdd }))

    await waitFor(() =>
      expect(api.createMission).toHaveBeenCalledWith(SLUG, {
        prompt: 'la première danse',
        scope: 'event',
      }),
    )
  })

  it('shows the server"s refusal against the field rather than as a toast', async () => {
    const api = fakeApi({
      createMission: vi.fn(async () => {
        throw new ApiError(409, 'mission.duplicate')
      }),
    })
    render(api)
    await screen.findByText(fr.admin.missionsEmpty)

    await type(fr.admin.missionPrompt, 'un selfie')
    await userEvent.click(screen.getByRole('button', { name: fr.admin.missionAdd }))

    expect(await screen.findByText(fr.errors['mission.duplicate'])).toBeVisible()
  })

  it('corrects a prompt in place, keeping the photographs already filed under it', async () => {
    // The whole reason editing exists: delete-and-recreate unfiles them.
    const api = fakeApi({
      ...withMissions(aMission({ id: 'm1', prompt: 'un selfi avec les mariés' })),
      updateMission: vi.fn(async () => undefined),
    })
    render(api)
    await screen.findByRole('listitem')

    await userEvent.click(
      screen.getByRole('button', { name: fr.admin.missionEdit('un selfi avec les mariés') }),
    )
    await type(fr.admin.missionPrompt, 'un selfie avec les mariés')
    await userEvent.click(screen.getByRole('button', { name: fr.admin.missionSave }))

    await waitFor(() =>
      expect(api.updateMission).toHaveBeenCalledWith(SLUG, 'm1', {
        prompt: 'un selfie avec les mariés',
        scope: 'guest',
      }),
    )
  })

  it('lets the host abandon a correction without changing anything', async () => {
    const api = fakeApi({
      ...withMissions(aMission({ id: 'm1', prompt: 'un selfie' })),
      updateMission: vi.fn(async () => undefined),
    })
    render(api)
    await screen.findByRole('listitem')

    await userEvent.click(screen.getByRole('button', { name: fr.admin.missionEdit('un selfie') }))
    await userEvent.click(screen.getByRole('button', { name: fr.admin.missionCancel }))

    expect(screen.getByRole('button', { name: fr.admin.missionAdd })).toBeVisible()
    expect(api.updateMission).not.toHaveBeenCalled()
  })

  it('asks before deleting, and says the photographs are safe', async () => {
    const api = fakeApi({
      ...withMissions(aMission({ id: 'm1', prompt: 'un selfie' })),
      deleteMission: vi.fn(async () => undefined),
    })
    render(api)
    await screen.findByRole('listitem')

    await userEvent.click(screen.getByRole('button', { name: fr.admin.missionDelete('un selfie') }))

    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText(fr.admin.missionDeleteConfirm)).toBeVisible()
    expect(api.deleteMission).not.toHaveBeenCalled()
  })

  it('deletes once the host confirms', async () => {
    const api = fakeApi({
      ...withMissions(aMission({ id: 'm1', prompt: 'un selfie' })),
      deleteMission: vi.fn(async () => undefined),
    })
    render(api)
    await screen.findByRole('listitem')

    await userEvent.click(screen.getByRole('button', { name: fr.admin.missionDelete('un selfie') }))
    const dialog = await screen.findByRole('dialog')
    await userEvent.click(
      within(dialog).getByRole('button', { name: fr.admin.missionDeleteAction }),
    )

    await waitFor(() => expect(api.deleteMission).toHaveBeenCalledWith(SLUG, 'm1'))
  })

  /** A list the server really removes from, so a row can go from the screen. */
  const deletableMissions = (...prompts: readonly string[]) => {
    let items = prompts.map((prompt, index) => aMission({ id: `m${index + 1}`, prompt }))
    return fakeApi({
      listMissions: vi.fn(async () => ({ items })),
      deleteMission: vi.fn(async (_slug: string, id: string) => {
        items = items.filter((mission) => mission.id !== id)
      }),
    })
  }

  const deleteMission = async (prompt: string): Promise<void> => {
    await userEvent.click(screen.getByRole('button', { name: fr.admin.missionDelete(prompt) }))
    const dialog = await screen.findByRole('dialog')
    await userEvent.click(
      within(dialog).getByRole('button', { name: fr.admin.missionDeleteAction }),
    )
    await waitFor(() => expect(screen.queryByText(prompt)).toBeNull())
  }

  it('keeps what the host is typing when another mission is deleted', async () => {
    render(deletableMissions('un selfie', 'la danse'))
    await screen.findAllByRole('listitem')
    await type(fr.admin.missionPrompt, 'le gâteau')

    await deleteMission('la danse')

    expect(screen.getByLabelText(fr.admin.missionPrompt)).toHaveValue('le gâteau')
  })

  it('keeps the correction under way when another mission is deleted', async () => {
    render(deletableMissions('un selfie', 'la danse'))
    await screen.findAllByRole('listitem')
    await userEvent.click(screen.getByRole('button', { name: fr.admin.missionEdit('un selfie') }))
    await type(fr.admin.missionPrompt, 'un selfie flou')

    await deleteMission('la danse')

    expect(screen.getByLabelText(fr.admin.missionPrompt)).toHaveValue('un selfie flou')
    expect(screen.getByRole('button', { name: fr.admin.missionSave })).toBeVisible()
  })

  it('leaves the correction of a mission that is deleted', async () => {
    render(deletableMissions('un selfie', 'la danse'))
    await screen.findAllByRole('listitem')
    await userEvent.click(screen.getByRole('button', { name: fr.admin.missionEdit('un selfie') }))

    await deleteMission('un selfie')

    expect(screen.getByLabelText(fr.admin.missionPrompt)).toHaveValue('')
    expect(screen.queryByRole('button', { name: fr.admin.missionSave })).toBeNull()
  })

  it.each([
    ['la danse', 'les chaussures'],
    ['les chaussures', 'la danse'],
  ])('puts the keyboard on a neighbour after %s is deleted', async (deleted, neighbour) => {
    render(deletableMissions('un selfie', 'la danse', 'les chaussures'))
    await screen.findAllByRole('listitem')

    await deleteMission(deleted)

    await waitFor(() =>
      expect(screen.getByRole('button', { name: fr.admin.missionEdit(neighbour) })).toHaveFocus(),
    )
  })

  it('puts the keyboard in the form after the last mission is deleted', async () => {
    render(deletableMissions('un selfie'))
    await screen.findAllByRole('listitem')

    await deleteMission('un selfie')

    await waitFor(() => expect(screen.getByLabelText(fr.admin.missionPrompt)).toHaveFocus())
  })

  it('does not take the keyboard back from a host who has moved on before the list is read', async () => {
    let release = () => {}
    const held = new Promise<void>((resolve) => {
      release = resolve
    })
    let deleted = false
    render(
      fakeApi({
        listMissions: vi.fn(async () => {
          if (!deleted) return { items: [aMission({ id: 'm1', prompt: 'un selfie' })] }
          await held
          return { items: [] }
        }),
        deleteMission: vi.fn(async () => {
          deleted = true
        }),
      }),
    )
    await screen.findByRole('listitem')
    await userEvent.click(screen.getByRole('button', { name: fr.admin.missionDelete('un selfie') }))
    const dialog = await screen.findByRole('dialog')
    await userEvent.click(
      within(dialog).getByRole('button', { name: fr.admin.missionDeleteAction }),
    )
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    await userEvent.click(screen.getByLabelText(fr.admin.missionScope))

    release()
    await screen.findByText(fr.admin.missionsEmpty)

    expect(screen.getByLabelText(fr.admin.missionScope)).toHaveFocus()
  })

  it('stops offering a thirteenth prompt, and says why', async () => {
    const full = Array.from({ length: 12 }, (_, index) =>
      aMission({ id: `m${index}`, prompt: `consigne ${index}` }),
    )
    render(fakeApi(withMissions(...full)))
    await screen.findAllByRole('listitem')

    expect(screen.getByLabelText(fr.admin.missionPrompt)).toBeDisabled()
    expect(screen.getByRole('button', { name: fr.admin.missionAdd })).toBeDisabled()
    expect(screen.getByText(fr.admin.missionsFull(12))).toBeVisible()
  })

  it('still lets a full list be corrected, because the ceiling is on adding', async () => {
    const full = Array.from({ length: 12 }, (_, index) =>
      aMission({ id: `m${index}`, prompt: `consigne ${index}` }),
    )
    render(fakeApi(withMissions(...full)))
    await screen.findAllByRole('listitem')

    await userEvent.click(screen.getByRole('button', { name: fr.admin.missionEdit('consigne 0') }))

    expect(screen.getByLabelText(fr.admin.missionPrompt)).toBeEnabled()
    expect(screen.getByRole('button', { name: fr.admin.missionSave })).toBeEnabled()
  })

  it('offers a retry when the list could not be read', async () => {
    const api = fakeApi({
      listMissions: vi.fn(async () => {
        throw new ApiError(500, 'unknown')
      }),
    })
    render(api)

    expect(await screen.findByRole('button', { name: fr.app.retry })).toBeVisible()
    // Inside a card whose title is a level 2, so the failure is a level 3 and not a second 2.
    expect(screen.getByRole('heading', { level: 3, name: fr.app.loadFailed })).toBeVisible()
  })

  it('renders a prompt as text, never as markup', () => {
    render(fakeApi(withMissions(aMission({ prompt: '<b>gras</b>' }))))

    return waitFor(() => {
      const row = screen.getByRole('listitem')
      expect(row).toHaveTextContent('<b>gras</b>')
      expect(row.querySelector('b')).toBeNull()
    })
  })

  describe('on an archived event', () => {
    const renderArchived = (api: Api) => render(api, { status: 'archived' })

    it('shows the missions with every control off, says why and offers no ideas', async () => {
      renderArchived(fakeApi(withMissions(aMission({ id: 'm1', prompt: 'un selfie' }))))
      await screen.findByRole('listitem')

      expect(screen.getByText(fr.errors['event.immutable'])).toBeVisible()
      expect(screen.getByLabelText(fr.admin.missionPrompt)).toBeDisabled()
      expect(screen.getByLabelText(fr.admin.missionScope)).toBeDisabled()
      expect(screen.getByRole('button', { name: fr.admin.missionAdd })).toBeDisabled()
      expect(screen.getByRole('button', { name: fr.admin.missionEdit('un selfie') })).toBeDisabled()
      expect(
        screen.getByRole('button', { name: fr.admin.missionDelete('un selfie') }),
      ).toBeDisabled()
      expect(screen.queryByRole('heading', { name: fr.admin.missionIdeas.title })).toBeNull()
    })

    it('does not call a full list full: it is archived, which the notice says', async () => {
      const twelve = Array.from({ length: 12 }, (_, i) =>
        aMission({ id: `m${i}`, prompt: `consigne ${i}` }),
      )
      renderArchived(fakeApi(withMissions(...twelve)))
      await screen.findAllByRole('listitem')

      expect(screen.queryByText(fr.admin.missionsFull(12))).toBeNull()
    })

    it('offers no starter set on an empty list', async () => {
      renderArchived(fakeApi())
      await screen.findByText(fr.admin.missionsEmpty)

      expect(screen.queryByRole('button', { name: fr.admin.missionIdeas.addSix })).toBeNull()
    })
  })

  describe('ideas', () => {
    const copy = fr.admin.missionIdeas
    const idea = (occasion: (typeof MISSION_OCCASIONS)[number], index: number) =>
      missionIdeas('fr', occasion)[index]!

    const addButton = (text: string) => screen.getByRole('button', { name: copy.addIdea(text) })

    it('opens on the occasion the look suggests, a wedding look on the wedding ideas', async () => {
      render(fakeApi(withMissions(aMission())), { ambiance: 'noces' })

      expect(await screen.findByRole('radio', { name: copy.occasions.wedding })).toBeChecked()
      expect(screen.getByText(idea('wedding', 0).text)).toBeVisible()
    })

    it('opens on every occasion for a look that says nothing, and one click changes it', async () => {
      render(fakeApi(withMissions(aMission())))

      expect(await screen.findByRole('radio', { name: copy.occasions.any })).toBeChecked()
      expect(screen.getByText(idea('any', 0).text)).toBeVisible()

      await userEvent.click(screen.getByRole('radio', { name: copy.occasions.company }))

      expect(screen.getByText(idea('company', 0).text)).toBeVisible()
      expect(screen.queryByText(idea('any', 0).text)).toBeNull()
    })

    it('adds an idea with its text and its scope, and reloads the list', async () => {
      const listMissions = vi.fn(async () => ({ items: [aMission({ prompt: 'autre chose' })] }))
      const api = fakeApi({ listMissions, createMission: vi.fn(async () => aMission()) })
      render(api, { ambiance: 'noces' })
      await screen.findByText(idea('wedding', 0).text)

      const dance = missionIdeas('fr', 'wedding').find((candidate) => candidate.scope === 'event')!
      await userEvent.click(addButton(dance.text))

      await waitFor(() =>
        expect(api.createMission).toHaveBeenCalledWith(SLUG, {
          prompt: dance.text,
          scope: 'event',
        }),
      )
      await waitFor(() => expect(listMissions).toHaveBeenCalledTimes(2))
      expect(await screen.findByText(fr.admin.missionAdded)).toBeVisible()
    })

    it('marks an idea the host already has, and offers no button for it', async () => {
      const taken = idea('any', 1)
      render(fakeApi(withMissions(aMission({ prompt: taken.text }))))
      await screen.findByRole('listitem')

      expect(screen.queryByRole('button', { name: copy.addIdea(taken.text) })).toBeNull()
      expect(screen.getAllByText(copy.added)).toHaveLength(1)
      expect(addButton(idea('any', 0).text)).toBeEnabled()
    })

    it('does not count a mission that differs only by case as the idea', async () => {
      // The server would take it as a new mission, so hiding the idea would hide something addable.
      const taken = idea('any', 1)
      render(fakeApi(withMissions(aMission({ prompt: taken.text.toLowerCase() }))))
      await screen.findByRole('listitem')

      expect(addButton(taken.text)).toBeEnabled()
    })

    it('marks the group ideas as for the whole evening', async () => {
      render(fakeApi(withMissions(aMission())), { ambiance: 'noces' })
      await screen.findByRole('listitem')

      const groups = missionIdeas('fr', 'wedding').filter(
        (candidate) => candidate.scope === 'event',
      )
      expect(screen.getAllByText(copy.evening)).toHaveLength(groups.length)
    })

    it('turns every button off at twelve missions and says why once', async () => {
      const full = Array.from({ length: 12 }, (_, index) =>
        aMission({ id: 'm' + index, prompt: 'consigne ' + index }),
      )
      render(fakeApi(withMissions(...full)))
      await screen.findAllByRole('listitem')

      for (const candidate of missionIdeas('fr', 'any')) {
        expect(addButton(candidate.text)).toBeDisabled()
      }
      // The form already says it: the ideas do not say it a second time beside it.
      expect(screen.getAllByText(fr.admin.missionsFull(12))).toHaveLength(1)
    })

    it('says why while a correction has the form open on a full list', async () => {
      const full = Array.from({ length: 12 }, (_, index) =>
        aMission({ id: 'm' + index, prompt: 'consigne ' + index }),
      )
      render(fakeApi(withMissions(...full)))
      await screen.findAllByRole('listitem')

      await userEvent.click(
        screen.getByRole('button', { name: fr.admin.missionEdit('consigne 0') }),
      )

      expect(addButton(idea('any', 0).text)).toBeDisabled()
      expect(screen.getAllByText(fr.admin.missionsFull(12))).toHaveLength(1)
    })

    it('shows the server’s refusal and reads the list again when an idea was added meanwhile', async () => {
      const listMissions = vi.fn(async () => ({ items: [aMission()] }))
      const api = fakeApi({
        listMissions,
        createMission: vi.fn(async () => {
          throw new ApiError(409, 'mission.duplicate')
        }),
      })
      render(api)
      await screen.findByRole('listitem')

      await userEvent.click(addButton(idea('any', 0).text))

      expect(await screen.findByText(fr.errors['mission.duplicate'])).toBeVisible()
      await waitFor(() => expect(listMissions).toHaveBeenCalledTimes(2))
    })

    it('offers the starter set only while there is no mission, and above the form', async () => {
      render(fakeApi())
      const starter = await screen.findByRole('button', { name: copy.addSix })

      const form = screen.getByLabelText(fr.admin.missionPrompt).closest('form')!
      // The ideas lead by order of display, and stay in one place in the tree: a block that
      // moved would forget the occasion the host had picked.
      const section = starter.closest('section')!
      expect(section.parentElement).toBe(form.parentElement)
    })

    it('does not offer the starter set once the host has a mission', async () => {
      render(fakeApi(withMissions(aMission())))
      await screen.findByRole('listitem')

      expect(screen.queryByRole('button', { name: copy.addSix })).toBeNull()
    })

    it('creates the first six ideas one after the other and reloads once', async () => {
      const listMissions = vi.fn(async () => ({ items: [] as readonly MissionDto[] }))
      const createMission = vi.fn(async (_slug: string, _input: MissionInput) => aMission())
      render(fakeApi({ listMissions, createMission }))
      await userEvent.click(await screen.findByRole('button', { name: copy.addSix }))

      await waitFor(() => expect(createMission).toHaveBeenCalledTimes(6))
      expect(createMission.mock.calls.map((call) => call[1])).toEqual(
        missionIdeas('fr', 'any')
          .slice(0, 6)
          .map(({ text, scope }) => ({ prompt: text, scope })),
      )
      expect(await screen.findByText(copy.ideasAdded(6))).toBeVisible()
      expect(listMissions).toHaveBeenCalledTimes(2)
    })

    it('skips an idea somebody added meanwhile, and counts only what it created', async () => {
      const listMissions = vi.fn(async () => ({ items: [] as readonly MissionDto[] }))
      const createMission = vi
        .fn(async () => aMission())
        .mockResolvedValueOnce(aMission())
        .mockRejectedValueOnce(new ApiError(409, 'mission.duplicate'))
      render(fakeApi({ listMissions, createMission }))
      await userEvent.click(await screen.findByRole('button', { name: copy.addSix }))

      await waitFor(() => expect(createMission).toHaveBeenCalledTimes(6))
      expect(await screen.findByText(copy.ideasAddedOf(5, 6))).toBeVisible()
      expect(listMissions).toHaveBeenCalledTimes(2)
    })

    it('stops at the ceiling, says how many went through and reloads once', async () => {
      const listMissions = vi.fn(async () => ({ items: [] as readonly MissionDto[] }))
      const createMission = vi
        .fn(async () => aMission())
        .mockResolvedValueOnce(aMission())
        .mockResolvedValueOnce(aMission())
        .mockRejectedValueOnce(new ApiError(409, 'mission.limitReached'))
      render(fakeApi({ listMissions, createMission }))
      await userEvent.click(await screen.findByRole('button', { name: copy.addSix }))

      expect(await screen.findByText(copy.ideasAddedOf(2, 6))).toBeVisible()
      expect(await screen.findByText(fr.errors['mission.limitReached'])).toBeVisible()
      // Two went through, the third was refused, and the other three were never tried.
      expect(createMission).toHaveBeenCalledTimes(3)
      expect(listMissions).toHaveBeenCalledTimes(2)
    })

    it('says a refusal beside the ideas, not under the form’s field', async () => {
      const api = fakeApi({
        ...withMissions(aMission()),
        createMission: vi.fn(async () => {
          throw new ApiError(409, 'mission.limitReached')
        }),
      })
      render(api)
      await screen.findByRole('listitem')

      await userEvent.click(addButton(idea('any', 0).text))

      const alert = await screen.findByRole('alert')
      expect(alert).toHaveTextContent(fr.errors['mission.limitReached'])
      expect(alert.closest('section')).toContainElement(addButton(idea('any', 1).text))
    })

    it('says so when every idea of the starter set was already there', async () => {
      const createMission = vi.fn(async () => {
        throw new ApiError(409, 'mission.duplicate')
      })
      render(fakeApi({ createMission }))
      await userEvent.click(await screen.findByRole('button', { name: copy.addSix }))

      expect(await screen.findByRole('alert')).toHaveTextContent(fr.errors['mission.duplicate'])
      expect(createMission).toHaveBeenCalledTimes(6)
    })

    it('keeps the ideas back while the list could not be read', async () => {
      render(
        fakeApi({
          listMissions: vi.fn(async () => {
            throw new ApiError(500, 'unknown')
          }),
        }),
      )
      await screen.findByRole('button', { name: fr.app.retry })

      expect(screen.queryByRole('button', { name: copy.addSix })).toBeNull()
      expect(screen.queryByText(idea('any', 0).text)).toBeNull()
    })

    it('writes the ideas in the language of the evening, not of the console', async () => {
      render(fakeApi(withMissions(aMission())), { wallLanguage: 'de', ui: 'en' })

      expect(await screen.findByText(missionIdeas('de', 'any')[0]!.text)).toBeVisible()
      expect(screen.queryByText(missionIdeas('en', 'any')[0]!.text)).toBeNull()
      expect(screen.queryByText(missionIdeas('fr', 'any')[0]!.text)).toBeNull()
      // The frame around them stays in the console's own language.
      expect(screen.getByRole('radio', { name: 'Wedding' })).toBeInTheDocument()
    })

    it('adds the idea in the language of the evening', async () => {
      const api = fakeApi({ createMission: vi.fn(async () => aMission()) })
      render(api, { wallLanguage: 'de', ui: 'en' })
      const german = missionIdeas('de', 'any')[0]!

      await userEvent.click(
        await screen.findByRole('button', { name: 'Add “' + german.text + '”' }),
      )

      await waitFor(() =>
        expect(api.createMission).toHaveBeenCalledWith(SLUG, {
          prompt: german.text,
          scope: german.scope,
        }),
      )
    })
  })
})
