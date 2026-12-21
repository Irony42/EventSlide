import { csrfHeaders } from './app'
import { invitedHost } from './invitation'
import type { Page } from '@playwright/test'
import type { TestApp } from './startTestApp'

/**
 * An evening ready for the Table screen (spec 52), through the API as the host's own pages do:
 * an invitation switched on, challenges, a menu of four courses, and replies with meals (an
 * anniversary for 40, with its guests, companions and children). Everything is returned that a spec
 * needs to check what the paper says.
 */
export const MISSIONS = [
  'La photo de groupe la plus ridicule',
  'Un selfie avec la personne la plus âgée de la soirée',
  'Les mains en l’air sur la piste de danse',
  'Le plus beau sourire du buffet',
  'Une photo avec le gâteau avant la première part',
  'Le toast, vu de la table',
  'Les chaussures de la soirée',
  'Un souvenir pour Léa, en une seule image',
] as const

export const MENU = {
  courses: [
    { label: 'Entrée', dishes: ['Velouté de potimarron', 'Terrine de campagne'] },
    { label: 'Plat', dishes: ['Volaille rôtie, gratin dauphinois', 'Risotto aux champignons'] },
    { label: 'Fromages', dishes: ['Plateau de fromages affinés'] },
    { label: 'Dessert', dishes: ['Fraisier maison'] },
  ],
  showOnInvite: true,
} as const

export interface SeededReply {
  readonly name: string
  readonly adults: number
  readonly kids: number
  readonly companions: readonly string[]
  readonly meals: readonly string[]
}

export const REPLIES: readonly SeededReply[] = [
  {
    name: 'Claire Dupont',
    adults: 2,
    kids: 0,
    companions: ['Marc'],
    meals: ['Volaille', 'Végétarien'],
  },
  {
    name: 'Famille Okafor',
    adults: 2,
    kids: 2,
    companions: ['Chidi', 'Ada', ''],
    meals: ['Volaille', 'Volaille', 'Végétarien', 'Volaille'],
  },
  { name: 'Élodie Bernard', adults: 1, kids: 0, companions: [], meals: ['Végétarien'] },
  {
    name: 'Jean-Michel Fournier',
    adults: 2,
    kids: 0,
    companions: ['Marie-Claire'],
    meals: ['Volaille', 'Volaille'],
  },
  { name: 'Zoé Lefèvre', adults: 1, kids: 0, companions: [], meals: ['Volaille'] },
  {
    name: 'Anatole Martin-Duchemin',
    adults: 2,
    kids: 0,
    companions: ['Hélène'],
    meals: ['Végétarien', 'Végétarien'],
  },
]

/** Seeded evenings of this process: one server serves many specs, retries and repeats, so a slug is never reused. */
let seeded = 0

export const seedTableEvent = async (
  host: Page,
  app: TestApp,
  prefix: string,
): Promise<{ readonly slug: string; readonly joinUrl: string }> => {
  seeded += 1
  const slug = `${prefix}-${seeded}`
  const { event } = await invitedHost(host, app, slug)
  const headers = await csrfHeaders(host.request, app)
  const form = await host.request.put(app.url(`/api/events/${slug}/rsvp-form`), {
    headers,
    data: {
      enabled: true,
      form: {
        partySize: { enabled: true, max: 8 },
        kidsSeparate: true,
        diet: false,
        companionNames: true,
        meals: { enabled: true, options: ['Volaille', 'Végétarien'] },
        questions: [],
      },
    },
  })
  if (form.status() !== 200) throw new Error(`rsvp-form ${form.status()}`)
  for (const prompt of MISSIONS) {
    const made = await host.request.post(app.url(`/api/events/${slug}/missions`), {
      headers,
      data: { prompt, scope: 'guest' },
    })
    if (made.status() !== 201) throw new Error(`mission ${made.status()}`)
  }
  const menu = await host.request.put(app.url(`/api/events/${slug}/menu`), { headers, data: MENU })
  if (menu.status() !== 200) throw new Error(`menu ${menu.status()}`)
  for (const reply of REPLIES) {
    const added = await host.request.post(app.url(`/api/events/${slug}/rsvps`), {
      headers,
      data: { ...reply, answer: 'yes', companions: [...reply.companions], meals: [...reply.meals] },
    })
    if (added.status() !== 201) throw new Error(`reply ${added.status()} ${await added.text()}`)
  }
  const read = await host.request.get(app.url(`/api/events/${slug}`))
  const { joinUrl } = (await read.json()) as { joinUrl: string }
  return { slug: event.slug, joinUrl }
}
