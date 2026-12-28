import { csrfHeaders, expect } from './app'
import type { APIRequestContext, APIResponse, Page } from '@playwright/test'
import type { TestApp } from './startTestApp'

/**
 * Saves an invitation the way the host's page does since spec 54: the date is the event's, saved by its
 * own route, and the invitation's text is saved without it. `startsAt`, `endsAt` and `timeZone` are
 * taken out of `data` for the first call; an hour is known unless `startTimeKnown` says otherwise.
 * Returns the answer to the text's save.
 */
export const saveInvitation = async (
  request: APIRequestContext,
  app: TestApp,
  slug: string,
  data: Readonly<Record<string, unknown>>,
): Promise<APIResponse> => {
  const headers = await csrfHeaders(request, app)
  const { startsAt, endsAt, timeZone, startTimeKnown, ...text } = data
  if (startsAt !== undefined) {
    const dated = await request.patch(app.url(`/api/events/${slug}/date`), {
      headers,
      data: {
        startsAt,
        startTimeKnown: startTimeKnown ?? true,
        timeZone: timeZone ?? 'Europe/Paris',
        endsAt: endsAt ?? null,
      },
    })
    expect(dated.status(), await dated.text()).toBe(200)
  }
  return request.put(app.url(`/api/events/${slug}/guest-invite`), { headers, data: text })
}

/**
 * An event with a switched-on invitation, through the API exactly as the host's own page does
 * (spec 29): the party of Léa, in Paris, with a venue, a two-line address and a short word.
 * Returns the event and the invitation's link as the host sees it.
 *
 * The server runs on the real clock, so the party has to stay ahead of it: 2032, whose days fall on the
 * same weekdays as in 2027 from March on. To move it again, take a year with the same calendar.
 */
export const invitedHost = async (
  page: Page,
  app: TestApp,
  slug: string,
): Promise<{ readonly event: { readonly slug: string }; readonly url: string }> => {
  const event = await app.seedEvent({ slug, name: 'Léa fête ses 40 ans' })
  const headers = await csrfHeaders(page.request, app)
  await saveInvitation(page.request, app, event.slug, {
    title: 'Léa fête ses 40 ans',
    startsAt: '2032-12-11T18:00:00Z',
    endsAt: '2032-12-12T01:00:00Z',
    timeZone: 'Europe/Paris',
    venueName: 'La Guinguette du Port',
    address: '12 quai de la Loire\n44000 Nantes',
    message: 'Apéro à 19 h, venez comme vous êtes.',
    language: 'fr',
  })
  const enabled = await page.request.post(
    app.url(`/api/events/${event.slug}/guest-invite/enable`),
    { headers, data: {} },
  )
  const { guestInvite } = (await enabled.json()) as { guestInvite: { url: string } }
  return { event, url: guestInvite.url }
}
