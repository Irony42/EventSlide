import { describe, expect, it } from 'vitest'
import { folioEntriesOf } from '../../../../domain/book/bookFolio'
import { TRIM_PT, drawPage } from '../drawBook'
import { album, drawOne, renderInputOf } from '../testing/renderFixtures'

/** Spec 53, P19: Riso's registration mark never sits against the number of the page. */
describe('Riso: the registration mark and the page number', () => {
  it('takes the side the number is not on, on every numbered page that has one', async () => {
    const input = await renderInputOf({ photos: album(30), options: { style: 'riso' } })
    const entries = folioEntriesOf(input.plan, input.language)
    let marked = 0
    for (const [i, page] of input.plan.pages.entries()) {
      const folio = entries[i]!
      const drawn = await drawOne(
        input,
        page.template,
        (ctx) => drawPage(ctx, page, { firstMessages: false, folio }),
        { page },
      )
      const mark = drawn.ornaments.find((o) => o.kind === 'regMark')
      const number = drawn.trace.find((t) => t.text === String(folio.number))
      if (mark === undefined || number === undefined) continue
      marked += 1
      const left = (mark.x + mark.w / 2) / TRIM_PT < 0.5
      expect(left, `${page.template} ${folio.number}`).toBe(number.x > TRIM_PT / 2)
    }
    expect(marked).toBeGreaterThan(0)
  })
})
