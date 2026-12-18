import { AUTHOR_LINE, MESSAGE_FONT_SIZE, QUOTE_FONT_SIZE, body, drawText, type DrawContext } from './context'
import { sheetBox, textBox } from './furniture'

export const drawQuote = (ctx: DrawContext): void => {
  const { input, texts } = ctx
  const message = texts.messages[0]
  if (message === undefined) return
  const box = textBox(ctx, 'quote', 0)
  drawText(ctx, '“', { ...box, y: box.y - 34, h: 40 }, {
    role: 'title',
    size: 44,
    color: input.colours.accentText,
    align: 'center',
  })
  const used = drawText(ctx, message.text, { ...box, h: box.h - 18 }, {
    role: 'body',
    size: QUOTE_FONT_SIZE,
    fit: true,
    minSize: 9,
    color: input.colours.ink,
    align: 'center',
    valign: 'middle',
    lineGap: 2,
  })
  if (message.author !== null) {
    drawText(ctx, message.author, { ...box, y: box.y + Math.max(used, box.h - 18) + 8, h: 14 }, {
      role: 'authors',
      size: body(ctx, 9),
      color: input.colours.accentText,
      align: 'center',
    })
  }
}

export const drawMessages = (ctx: DrawContext, first: boolean): void => {
  const { input, texts } = ctx
  if (first) {
    drawText(ctx, input.texts.guestbook, sheetBox(ctx, 15, 6, 70, 6), {
      role: 'title',
      size: 14,
      color: input.colours.ink,
      align: 'center',
    })
  }
  texts.messages.forEach((message, i) => {
    const box = textBox(ctx, 'messages', i)
    const used = drawText(ctx, message.text, { ...box, h: box.h - AUTHOR_LINE }, {
      role: 'body',
      size: body(ctx, MESSAGE_FONT_SIZE),
      color: input.colours.ink,
      lineGap: 1,
    })
    if (message.author !== null) {
      drawText(ctx, `— ${message.author}`, { ...box, y: box.y + used + 3, h: 14 }, {
        role: 'authors',
        size: body(ctx, 8),
        color: input.colours.accentText,
      })
    }
  })
}
