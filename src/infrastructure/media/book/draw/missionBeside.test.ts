import { describe, expect, it } from 'vitest'
import { printsMissionBeside } from '../../../../domain/book/bookMissionPrint'
import { BOOK_STYLES } from '../../../../domain/book/bookOptionsV2'
import type { PlanPage } from '../../../../domain/book/bookPlan'
import { BOOK_TEMPLATES, type TemplateId } from '../../../../domain/book/bookTemplates'
import { drawPage } from '../drawBook'
import { album, drawOne, renderInputOf } from '../testing/renderFixtures'

const PROMPT = 'La plus belle danse'
/** Every page that places photographs without being a mission's own. */
const TEMPLATES: readonly TemplateId[] = [
  'single',
  'full',
  'twoStack',
  'twoSide',
  'heroTwo',
  'portraitHero',
  'threePortraits',
  'grid4',
  'grid4Portrait',
  'strip6',
  'sticker6',
  'favourites',
  'contactSheet',
  'wide',
]

describe.each(BOOK_STYLES)('where %s writes a mission’s prompt', (style) => {
  it('is where the proof says it does, with a caption and without', async () => {
    const photos = album(8)
    const input = await renderInputOf({ photos, options: { style }, missions: () => PROMPT })
    const drawn: string[] = []
    const said: string[] = []
    for (const template of TEMPLATES) {
      for (const captioned of [false, true]) {
        const page: PlanPage = {
          template,
          chapter: 0,
          slots: photos
            .slice(0, BOOK_TEMPLATES[template].slots.length)
            .map((photo) => ({ photoId: photo.id })),
        }
        const texts = await input.pageTexts(page)
        const { trace } = await drawOne(
          {
            ...input,
            pageTexts: async () => ({
              ...texts,
              captions: texts.captions.map(() => (captioned ? 'Santé' : null)),
            }),
          },
          template,
          (ctx) => drawPage(ctx, page, { firstMessages: false, half: 'right' }),
          { page },
        )
        const name = `${template}${captioned ? ' captioned' : ''}`
        if (trace.some((t) => t.text.includes(PROMPT))) drawn.push(name)
        if (printsMissionBeside(input.style, template, captioned)) said.push(name)
      }
    }
    expect(said).toEqual(drawn)
  })
})
