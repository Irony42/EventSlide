/**
 * The three styles of the photo book, on a demonstration album, for a human to read (spec 26).
 *
 * Not part of any suite and asserting nothing: it composes a plan, draws it with the real renderer
 * and writes the PDFs, then photographs some pages of each into PNGs. A missing file is the report.
 * Nothing it writes belongs in the repository.
 *
 *   npx tsx scripts/bookShowcase.mts --out <dir> [--images <dir of .webp or .jpg>] [--pages 1,2,3]
 *   npx tsx scripts/bookShowcase.mts --out <dir> --originals <dir> [--photos 120] [--styles classique] [--no-png]
 *
 * The photographs are the crops of the images in `--images` (the mock-ups' pictures), cut to the
 * shapes guests send: mostly 3:4 phone portraits, some landscapes, a few squares. Pages become PNGs
 * through the browser's own PDF viewer (system Chrome, or Playwright's browser).
 *
 * `--originals <dir>` (spec 48, A1) draws the way the server does: the printer version from **original** phone photographs
 * (12 Mpx JPEGs, made in `<dir>` from the mock-up pictures when it holds none; photograph `i` is file `i` modulo their number),
 * the screen book from the `display` rendition (2560 px, q82, written once under `<dir>/_display`). Each is read from the disk
 * **when the renderer asks**, as the use case does, so the peak of the process printed per style is the one a real book has.
 * `--no-png` stops after the PDFs (a bench), `--no-retouch` draws without the automatic retouch (spec 48, PR 2); `--print` takes the pages' PNGs from the printer interior instead of the screen book.
 */

import { mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { chromium } from 'playwright'
import sharp from 'sharp'
import type { BookRenderInput, PageTexts } from '../src/application/ports/bookRenderer'
import type { BookChunk } from '../src/application/ports/bookFileStore'
import { resolveEndpapers } from '../src/domain/book/bookEndpapers'
import { pickCoverPhoto } from '../src/domain/book/bookCover'
import type { BookMessage, BookPhoto } from '../src/domain/book/bookInput'
import { BOOK_STYLES, type BookOptionsV2 } from '../src/domain/book/bookOptionsV2'
import { createDraft, factsOf } from '../src/domain/book/bookDraft'
import { applyBookEdit, type BookEdit } from '../src/domain/book/bookEditPlan'
import { hostTextsOf } from '../src/domain/book/bookHostTexts'
import { bookNumbers, composeBook, type PlanPage } from '../src/domain/book/bookPlan'
import { programmeLabelsOf, programmeSlotsOf } from '../src/domain/book/bookProgramme'
import { pageCountOf } from '../src/domain/book/bookTemplates'
import { planForPrint } from '../src/domain/book/bookPrint'
import {
  isPrintPreset,
  PRINT_PRESETS,
  type BookPrintPreset,
} from '../src/domain/book/bookPrintPresets'
import { BOOK_STYLE_DEFS, resolveBookColours } from '../src/domain/book/bookStyles'
import { BOOK_TEXTS } from '../src/domain/book/bookTexts'
import { formatClock, formatLongDate, localParts } from '../src/domain/book/bookTime'
import {
  asGuestbookEntryId,
  asGuestId,
  asMissionId,
  asPhotoId,
  type GuestbookEntryId,
  type PhotoId,
} from '../src/domain/shared/ids'
import { createPdfBookRenderer } from '../src/infrastructure/media/pdfBookRenderer'

const flag = (name: string): string | undefined => {
  const at = process.argv.indexOf(name)
  return at >= 0 ? process.argv[at + 1] : undefined
}
const OUT = flag('--out') ?? join(process.cwd(), 'book-showcase')
const IMAGES = flag('--images') ?? 'C:/src/eventslide-suivi/maquettes/livre-photo-2026-11-19/img'
/** `--styles riso,noir` draws only those styles (all of them by default). */
const ONLY = flag('--styles')?.split(',')
const STYLES = BOOK_STYLES.filter((style) => ONLY === undefined || ONLY.includes(style))
/** `--programme` names the chapters from a demonstration invitation programme (spec 47, PR 6). */
const PROGRAMME = process.argv.includes('--programme')
/** `--draft` draws a draft in which the host used everything (spec 47): dedication, a page of text, her own texts, a focal point. */
const DRAFT = process.argv.includes('--draft')
/** `--preset glued|layflat|noBleed|standard` (spec 48, A5): the printer preset the version is drawn with. */
const PRESET: BookPrintPreset = isPrintPreset(flag('--preset'))
  ? (flag('--preset') as BookPrintPreset)
  : 'standard'

/** `--missions` answers three missions (spec 49) and shows their pages instead of the default list. */
const MISSIONS = process.argv.includes('--missions')
const MISSION_PROMPTS: Record<string, string> = {
  ma: 'Le selfie le plus drôle avec les mariés',
  mb: 'Faites une photo de groupe devant le gâteau',
  mc: 'Montrez-nous votre plus beau pas de danse de toute la soirée, sans filtre',
}
/** `--endpapers colour|pattern|mosaic` draws the endpapers (spec 49, PR 3). */
const ENDPAPERS = flag('--endpapers') as 'colour' | 'pattern' | 'mosaic' | undefined
const COUNT = Number(flag('--photos') ?? 74)
/** Spec 49, PR 5: `--timeline` adds the curve of the evening, `--hour-footer` the hour under a page of photographs, `--evening` spreads the photographs as a bell over an evening (19 h to 01 h, peak 22 h 15). */
const TIMELINE = process.argv.includes('--timeline')
const HOUR_FOOTER = process.argv.includes('--hour-footer')
const EVENING = process.argv.includes('--evening')
/** `--language de` writes the book in another language. */
const LANGUAGE = (flag('--language') ?? 'fr') as BookOptionsV2['language']
/** A small seeded generator, so that an evening is the same on every run. */
const rng = ((seed: number) => () => {
  seed = (seed + 0x6d2b79f5) >>> 0
  let t = seed
  t = Math.imul(t ^ (t >>> 15), t | 1)
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
})(49)
const bell = (): number => Math.sqrt(-2 * Math.log(1 - rng())) * Math.cos(2 * Math.PI * rng())
/** `--originals <dir>`: draw from original phone photographs read from the disk on demand (spec 48, A1). */
const ORIGINALS = flag('--originals')
const NO_PNG = process.argv.includes('--no-png')
/** `--no-retouch` draws without the automatic retouch of the photographs (spec 48, PR 2), to time and weigh it against the default. */
const thumbs = new Map<string, Buffer>()
const RETOUCH = !process.argv.includes('--no-retouch')
const PRINT_PNG = process.argv.includes('--print')
const PAGES = (flag('--pages') ?? '1,2,3,4,5,6,8,10,14,18,24,30,36,40').split(',')

/**
 * The host's captions of the draft variant, on the first photograph pages: her own words on three photographs (one at the
 * limit of 140 characters, so that it is drawn at its floor), and the guest's caption hidden on a fourth. `taken` answers,
 * per photograph, what the book prints: her text, or `null` for none.
 */
const captionSteps = (
  plan: ReturnType<typeof composeBook>,
  photos: readonly BookPhoto[],
  taken: Map<string, string | null>,
): BookEdit[] => {
  const placed = plan.pages
    .filter((page) => page.template !== 'favourites' && page.template !== 'contactSheet')
    .flatMap((page) => page.slots.map((slot) => slot.photoId))
  const long =
    'Ce soir-là, personne ne voulait partir : on a dansé, chanté, ri aux éclats, et la lumière des guirlandes a tout éclairé.'
  const steps: BookEdit[] = []
  const own = (photoId: BookPhoto['id'], text: string): void => {
    taken.set(photoId, text)
    steps.push({ op: 'setCaption', photoId, caption: { mode: 'own', text } })
  }
  if (placed[0] !== undefined) own(placed[0], 'Les préparatifs')
  if (placed[1] !== undefined) own(placed[1], 'Mamie Jo, la reine de la piste')
  if (placed[2] !== undefined) own(placed[2], long.slice(0, 140))
  // A guest caption (the even photographs have one) the host does not want printed.
  const hidden = placed.slice(3).find((id) => photos.findIndex((p) => p.id === id) % 2 === 0)
  if (hidden !== undefined) {
    taken.set(hidden, null)
    steps.push({ op: 'setCaption', photoId: hidden, caption: { mode: 'hidden' } })
  }
  return steps
}

const GUESTS = ['Léa', 'Hugo', 'Inès', 'Karim', 'Mamie Jo', 'Camille', 'Sacha', 'Noor', 'Tom']
const CAPTIONS = [
  'On y est !',
  'Les guirlandes, enfin allumées.',
  'Le soleil s’en va.',
  'Derrière la grange.',
  'Le bouquet !',
  'Même pas peur de la piste.',
]
const MESSAGES = [
  'Merci pour cette soirée, on n’oubliera jamais la piste de danse sous les guirlandes.',
  'Longue vie aux mariés !',
  'Le gâteau était incroyable, la musique encore mieux. À refaire très vite, avec la même équipe.',
  'Bravo à tous les deux, on vous aime.',
  'Une journée comme on en rêve. Merci de nous avoir fait une place dans votre histoire, c’est un cadeau que nous garderons longtemps, longtemps.',
  'Santé !',
]

const SHAPES: [number, number][] = [
  [1500, 2000],
  [1500, 2000],
  [1500, 2000],
  [2000, 1500],
  [1500, 2000],
  [1600, 1600],
  [2000, 1500],
]

/** The pages of each book as the PDF has them (the plan's plus the two covers), to read a negative `--pages` entry from the end. */
const totals = new Map<string, number>()
/** The PDF page of the timeline page of each book, when it has one (`--pages timeline`). */
const timelineOf = new Map<string, number>()

/** Twelve-megapixel phone JPEGs (4000 x 3000, portrait and landscape), with sensor-like noise so they weigh what a phone's do. */
const makeOriginals = async (dir: string, sources: Buffer[]): Promise<void> => {
  const shapes: [number, number][] = [
    [3000, 4000],
    [4000, 3000],
    [3000, 4000],
    [3000, 4000],
    [4000, 3000],
    [3000, 4000],
    [3000, 4000],
    [3000, 3000],
  ]
  for (const [i, [width, height]] of shapes.entries()) {
    const noise = Buffer.alloc(width * height * 3)
    let state = 0x9e3779b1 + i
    for (let at = 0; at < noise.length; at += 1) {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0
      noise[at] = 80 + ((state >>> 24) % 96)
    }
    const picture = await sharp(sources[i % sources.length])
      .resize(width, height, { fit: 'cover', position: 'attention' })
      .toBuffer()
    const out = await sharp(picture)
      .composite([{ input: noise, raw: { width, height, channels: 3 }, blend: 'soft-light' }])
      .jpeg({ quality: 92 })
      .toBuffer()
    await writeFile(join(dir, `phone-${i}.jpg`), out)
  }
}

interface OriginalFile {
  readonly original: string
  readonly display: string
  readonly width: number
  readonly height: number
}

/** The files of `--originals`, their `display` renditions written beside them once. */
const originalFiles = async (dir: string, sources: Buffer[]): Promise<OriginalFile[]> => {
  await mkdir(join(dir, '_display'), { recursive: true })
  let names = (await readdir(dir)).filter((name) => /\.jpe?g$/i.test(name)).sort()
  if (names.length === 0) {
    await makeOriginals(dir, sources)
    names = (await readdir(dir)).filter((name) => /\.jpe?g$/i.test(name)).sort()
  }
  const files: OriginalFile[] = []
  for (const name of names) {
    const original = join(dir, name)
    const display = join(dir, '_display', name)
    const meta = await sharp(original).metadata()
    try {
      await stat(display)
    } catch {
      await sharp(original)
        .resize(2560, 2560, { fit: 'inside', withoutEnlargement: true })
        .jpeg({ quality: 82 })
        .toFile(display)
    }
    files.push({ original, display, width: meta.width as number, height: meta.height as number })
  }
  return files
}

const main = async (): Promise<void> => {
  await mkdir(OUT, { recursive: true })
  const files = (await readdir(IMAGES)).filter((name) => /\.(webp|jpe?g|png)$/i.test(name)).sort()
  const sources = await Promise.all(files.map((name) => readFile(join(IMAGES, name))))

  // ---- the demonstration album: three moments of an evening ----
  const start = Date.UTC(2026, 5, 14, 14, 0)
  const photos: BookPhoto[] = []
  const bytes = new Map<PhotoId, Uint8Array>()
  // The server's own limits (sharpImageProcessor.ts), so the peak printed is the one a real box has.
  if (ORIGINALS !== undefined) {
    sharp.cache({ files: 0, memory: 64 })
    sharp.concurrency(2)
  }
  const originals = ORIGINALS === undefined ? null : await originalFiles(ORIGINALS, sources)
  const fileOf = new Map<PhotoId, OriginalFile>()
  for (let i = 0; i < COUNT; i += 1) {
    const file = originals === null ? null : (originals[i % originals.length] as OriginalFile)
    const [width, height] =
      file === null ? (SHAPES[i % SHAPES.length] as [number, number]) : [file.width, file.height]
    const id = asPhotoId(`demo-${String(i).padStart(3, '0')}`)
    const moment = Math.floor((i * 3) / COUNT)
    photos.push({
      id,
      createdAt: EVENING
        ? new Date(
            Date.UTC(2026, 5, 14, 17, 0) +
              Math.round(Math.min(400, Math.max(0, 195 + 70 * bell()))) * 60_000,
          )
        : new Date(start + (moment * 4 * 60 + (i % Math.ceil(COUNT / 3)) * 3) * 60_000),
      width,
      height,
      guestId: asGuestId(`guest-${i % GUESTS.length}`),
      reactions: i % 7 === 0 ? 3 + (i % 5) : 0,
      highlighted: i === 12 || i === 33,
      missionId: MISSIONS
        ? i % 9 === 1
          ? asMissionId('ma')
          : i % 5 === 2
            ? asMissionId('mb')
            : i % 23 === 4
              ? asMissionId('mc')
              : null
        : null,
      challengeId: null,
      hasCaption: i % 2 === 0,
    })
    if (file !== null) fileOf.set(id, file)
    else
      bytes.set(
        id,
        await sharp(sources[i % sources.length])
          .resize(width, height, { fit: 'cover', position: i % 2 === 0 ? 'attention' : 'centre' })
          .jpeg({ quality: 82 })
          .toBuffer(),
      )
  }
  const messages: BookMessage[] = MESSAGES.map((text, i) => ({
    id: asGuestbookEntryId(`m${i}`),
    guestId: asGuestId(`guest-${i % GUESTS.length}`),
    createdAt: new Date(start + (i + 1) * 40 * 60_000),
    length: text.length,
  }))
  const messageText = new Map<GuestbookEntryId, string>(
    messages.map((message, i) => [message.id, MESSAGES[i] as string]),
  )

  const missionPagesOf = new Map<string, number[]>()
  for (const style of STYLES) {
    const options: BookOptionsV2 = {
      title: 'Camille & Sacha',
      subtitle: '',
      language: LANGUAGE,
      style,
      selection: { kind: 'all' },
      showAuthors: true,
      showCaptions: true,
      includeGuestbook: true,
      printVersion: true,
      printPreset: PRESET,
      timeZone: 'Europe/Paris',
      ...(TIMELINE ? { timeline: true } : {}),
      ...(HOUR_FOOTER ? { hourFooter: true } : {}),
      ...(MISSIONS ? { missions: true } : {}),
      ...(ENDPAPERS === undefined ? {} : { endpapers: ENDPAPERS }),
    }
    const moments = [
      { id: 'aaaaaaaa', label: 'La cérémonie', time: '16:10', place: 'Chapelle des Grands Chênes' },
      {
        id: 'bbbbbbbb',
        label: 'Le dîner dans la grange',
        time: '19:50',
        place: 'Domaine des Grands Chênes, salle de réception',
      },
      { id: 'cccccccc', label: 'La soirée dansante', day: 1, time: '00:05' },
    ]
    const programme = PROGRAMME
      ? {
          slots: programmeSlotsOf({ startsAt: new Date(start), timeZone: 'Europe/Paris' }, moments),
          labels: programmeLabelsOf(moments),
        }
      : null
    const bookInput = {
      ...(MISSIONS
        ? {
            missions: ['ma', 'mb', 'mc'].map((id, n) => ({
              id: asMissionId(id),
              createdAt: new Date(n),
            })),
          }
        : {}),
      ...(programme === null ? {} : { programme: programme.slots }),
      photos,
      messages,
      counts: {
        photos: photos.length,
        photographers: GUESTS.length,
        hearts: photos.reduce((n, p) => n + p.reactions, 0),
        messages: messages.length,
        voices: 2,
        videos: 3,
      },
    }
    let plan = composeBook(bookInput, options)
    let host: BookRenderInput['host']
    /** The host's own captions of a draft: a text of her own, or none at all (spec 47). */
    const hostCaptions = new Map<string, string | null>()
    let coverTitle = options.title
    const coverSubtitle = formatLongDate(start, options.timeZone, 'fr')
    if (DRAFT) {
      const facts = factsOf(bookInput)
      let draft = createDraft(bookInput, options, new Date(0))
      const long =
        'Un titre très long pour voir où il se pose, jusqu’à la limite des quatre-vingts signes permis ici.'
      const steps: BookEdit[] = [
        {
          op: 'setDedication',
          value: {
            text: 'Pour Mamie Jo, qui a dansé jusqu’au bout de la nuit et nous a appris que la fête ne s’arrête que lorsqu’on le décide.',
            signature: 'Camille & Sacha',
          },
        },
        { op: 'addTextPage', chapter: 0 },
        {
          op: 'setText',
          key: 'thanksTitle',
          text: 'Merci à vous tous, venus de si loin pour nous',
        },
        {
          op: 'setText',
          key: 'endNote',
          text: 'On se retrouve l’année prochaine, au même endroit, avec la même musique et encore plus de guirlandes. Gardez la date !',
        },
        {
          op: 'setText',
          key: 'back',
          text: 'Un album fait de 74 photos prises par vous, pour garder cette journée de juin longtemps.',
        },
        { op: 'setChapterText', chapter: 0, field: 'title', text: 'Avant que tout commence' },
        {
          op: 'setChapterText',
          chapter: 0,
          field: 'subtitle',
          text: 'Les préparatifs, les rires, les derniers réglages',
        },
        { op: 'setFocal', photoId: photos[0]!.id, focal: { x: 0.15, y: 0.25 } },
        // Every chapter title is the host's own, the longest one at its limit.
        ...plan.chapters.slice(1).map((_, i): BookEdit => ({
          op: 'setChapterText',
          chapter: i + 1,
          field: 'title',
          text:
            i === 0
              ? 'Le grand soir, les discours, la piste de danse et le gâteau'
              : `Chapitre ${i + 2} : la suite de la fête`,
        })),
        ...captionSteps(plan, photos, hostCaptions),
      ]
      for (const step of steps) {
        const done = applyBookEdit(draft, step, facts)
        if (!done.ok) throw new Error(`refused ${step.op}`)
        draft = done.value.draft
      }
      const entry = draft.edits.textPages[0]!
      const set = applyBookEdit(
        draft,
        {
          op: 'setTextPage',
          id: entry.id,
          title: 'Le programme du lendemain',
          text: 'Brunch dès onze heures dans le jardin, pour ceux qui tiennent encore debout. Café, jus de fruits et restes de gâteau. Les enfants pourront se baigner dans la rivière, sous bonne garde. Nous finirons par une photo de groupe, la dernière, celle que nous encadrerons.',
        },
        facts,
      )
      if (!set.ok) throw new Error('refused setTextPage')
      draft = set.value.draft
      plan = draft.plan
      host = hostTextsOf(draft.edits)
      coverTitle = long.slice(0, 80)
    }
    const print = planForPrint(
      plan.pages,
      style,
      new Map(photos.map((p) => [p.id, p])),
      PRINT_PRESETS[PRESET],
    )
    const texts = BOOK_TEXTS[LANGUAGE]
    const nameOf = (guest: string | null): string | null =>
      guest === null ? null : (GUESTS[Number(guest.replace('guest-', ''))] ?? null)
    const photoIndex = new Map(photos.map((p, i) => [p.id, i]))
    const pageTexts = async (page: PlanPage): Promise<PageTexts> => ({
      captions: page.slots.map((slot) => {
        const i = photoIndex.get(slot.photoId) as number
        if (hostCaptions.has(slot.photoId)) return hostCaptions.get(slot.photoId) as string | null
        return i % 2 === 0 ? (CAPTIONS[i % CAPTIONS.length] as string) : null
      }),
      authors: page.slots.map((slot) =>
        nameOf(photos[photoIndex.get(slot.photoId) as number]?.guestId ?? null),
      ),
      times: page.slots.map((slot) => {
        const at = photos.find((photo) => photo.id === slot.photoId)!.createdAt.getTime()
        const parts = localParts(at, options.timeZone)
        return formatClock(parts.hour, parts.minute, LANGUAGE)
      }),
      missions: page.slots.map((slot) => {
        const id = photos[photoIndex.get(slot.photoId) as number]?.missionId
        return MISSIONS && id !== null && id !== undefined ? (MISSION_PROMPTS[id] ?? null) : null
      }),
      messages: (page.messageIds ?? []).map((id) => ({
        text: messageText.get(id) as string,
        author: nameOf(messages.find((m) => m.id === id)?.guestId ?? null),
      })),
      photographers:
        page.template === 'thanks'
          ? plan.photographers.map((p) => ({
              name: nameOf(p.guestId) as string,
              photoCount: p.photoCount,
            }))
          : [],
    })
    const input: BookRenderInput = {
      plan,
      numbers: bookNumbers(plan, photos),
      printPages: print.kind === 'ready' ? print.pages : null,
      printPreset: PRESET,
      retouch: RETOUCH,
      style: BOOK_STYLE_DEFS[style],
      colours: resolveBookColours(style, 345),
      language: LANGUAGE,
      timeZone: options.timeZone,
      hourFooter: HOUR_FOOTER,
      texts,
      ...(programme === null ? {} : { programme: programme.labels }),
      cover: {
        title: coverTitle,
        subtitle: coverSubtitle,
        photoId: pickCoverPhoto(plan),
      },
      ...(host === undefined ? {} : { host }),
      logo: null,
      endpapers: resolveEndpapers(
        ENDPAPERS,
        style,
        resolveBookColours(style, 345),
        photos,
        'showcase',
        pickCoverPhoto(plan),
      ),
      // The server's way: one file read when the renderer asks, nothing held here.
      photo: async (id, source = 'display') => {
        const file = fileOf.get(id)
        if (file === undefined) return bytes.get(id) as Uint8Array
        return readFile(source === 'original' ? file.original : file.display)
      },
      // The stored `thumb` rendition (320 px), made once per photograph here as the ingest makes it once.
      thumb: async (id) => {
        let thumb = thumbs.get(id)
        if (thumb === undefined) {
          const file = fileOf.get(id)
          const whole =
            file === undefined ? (bytes.get(id) as Uint8Array) : await readFile(file.display)
          thumb = await sharp(whole)
            .resize(320, 320, { fit: 'inside' })
            .jpeg({ quality: 80 })
            .toBuffer()
          thumbs.set(id, thumb)
        }
        return thumb
      },
      pageTexts,
      closing: {
        videosNote: texts.videosNotIncluded(3),
        voicesNote: texts.voicesNotIncluded(2),
        extraMessagesNote: null,
      },
    }

    const parts: Record<BookChunk['kind'], Uint8Array[]> = {
      screen: [],
      printInterior: [],
      printCover: [],
    }
    // The peak of the process while it draws, to read next to the time (the spike of the PR).
    let peak = 0
    const sampler = setInterval(() => (peak = Math.max(peak, process.memoryUsage().rss)), 50)
    const t0 = performance.now()
    for await (const chunk of createPdfBookRenderer({}).render(input))
      parts[chunk.kind].push(chunk.bytes)
    clearInterval(sampler)
    const megabytes = (kind: BookChunk['kind']): string =>
      (parts[kind].reduce((n, c) => n + c.byteLength, 0) / 1048576).toFixed(1)
    console.log(
      `${style}: ${plan.pages.length} plan pages in ${((performance.now() - t0) / 1000).toFixed(1)} s, ` +
        `peak ${(peak / 1048576).toFixed(0)} MB, screen ${megabytes('screen')} MB, ` +
        `interior ${megabytes('printInterior')} MB, cover ${megabytes('printCover')} MB`,
    )
    totals.set(style, pageCountOf(plan.pages) + 2)
    const timelineAt = plan.pages.findIndex((page) => page.template === 'timeline')
    if (timelineAt >= 0) timelineOf.set(style, 3 + pageCountOf(plan.pages.slice(0, timelineAt)))
    missionPagesOf.set(
      style,
      plan.pages.flatMap((p, k) =>
        p.template === 'missionOpen' || p.template === 'missionSheet'
          ? [pageCountOf(plan.pages.slice(0, k)) + 3]
          : [],
      ),
    )
    const names = {
      screen: `${style}.pdf`,
      printInterior: `${style}-imprimeur.pdf`,
      printCover: `${style}-couverture.pdf`,
    }
    for (const kind of ['screen', 'printInterior', 'printCover'] as const) {
      if (parts[kind].length === 0) continue
      await writeFile(join(OUT, names[kind]), Buffer.concat(parts[kind]))
    }
  }

  if (NO_PNG) return
  // ---- pages to PNG, through the browser's PDF viewer ----
  let browser
  try {
    browser = await chromium.launch({ channel: 'chrome', headless: true })
  } catch {
    browser = await chromium.launch({ headless: true })
  }
  for (const style of STYLES) {
    const missionPages = MISSIONS ? (missionPagesOf.get(style) as number[]) : PAGES
    for (const wanted of missionPages) {
      const asked = wanted === 'timeline' ? timelineOf.get(style) : Number(wanted)
      if (asked === undefined) continue
      const n = asked < 0 ? (totals.get(style) as number) + 1 + asked : asked
      const url = `file:///${join(OUT, PRINT_PNG ? `${style}-imprimeur.pdf` : `${style}.pdf`).replaceAll('\\', '/')}#page=${n}&zoom=page-fit&toolbar=0&navpanes=0&view=Fit`
      // A page of its own each time: the viewer ignores a changed #page on the document it holds.
      const page = await browser.newPage({ viewport: { width: 1000, height: 1000 } })
      await page.goto(url)
      await page.waitForTimeout(1200)
      await page.screenshot({
        path: join(
          OUT,
          `${style}${PRINT_PNG ? '-imprimeur' : ''}-p${String(n).padStart(2, '0')}.png`,
        ),
      })
      await page.close()
    }
  }
  await browser.close()
}

await main()
