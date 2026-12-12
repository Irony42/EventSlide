import { describe, expect, it } from 'vitest'
import { FX_AMBIANCES } from './particles'
import { AMBIANCES, type AmbianceFx } from './ambiances'
import { hidesStaticGarland, loadAmbiance, peekAmbiance } from './loadAmbiance'
import { GUEST_DECOR, GUEST_WAHOU_AMBIANCES, loadGuestDecor, peekGuestDecor } from './guest'
import { veilleeFx } from './ambiances/veillee'

/**
 * The decor reaches a page one ambiance at a time (`loadAmbiance.ts`, `guest/scene.ts`): a guest's
 * first download carried the wall decor of all thirteen ambiances and the phone decor of all nine
 * (+26 kB on the entry, +72 kB on a preloaded chunk) when `GuestFx` imported them statically.
 *
 * The bundler (Rolldown) links a chunk to every module it imports, whether or not the import is used,
 * so the rule is on the import graph: from the components a page mounts, no static import may reach
 * an eager registry or one ambiance's scenes. Only `import()` may.
 */
const globbed = {
  ...import.meta.glob<string>('../../design-system/components/*.{ts,tsx}', {
    query: '?raw',
    import: 'default',
    eager: true,
  }),
  ...import.meta.glob<string>('./**/*.ts', { query: '?raw', import: 'default', eager: true }),
  ...import.meta.glob<string>(['../../features/wall/**/*.{ts,tsx}', '!**/*.test.{ts,tsx}'], {
    query: '?raw',
    import: 'default',
    eager: true,
  }),
}

/** A path from `web/src`, with `.` and `..` resolved. */
const normal = (path: string): string => {
  const out: string[] = []
  for (const step of path.split('/')) {
    if (step === '..') out.pop()
    else if (step !== '.' && step !== '') out.push(step)
  }
  return out.join('/')
}

/** Every module, keyed by its path from `web/src` (this file is `lib/particles/lazyRegistry.test.ts`). */
const sources: Record<string, string> = Object.fromEntries(
  Object.entries(globbed).map(([key, source]) => [normal(`lib/particles/${key}`), source]),
)

const resolve = (from: string, spec: string): string | undefined => {
  if (!spec.startsWith('.')) return undefined
  const base = normal(`${from.split('/').slice(0, -1).join('/')}/${spec}`)
  return [`${base}.ts`, `${base}.tsx`, `${base}/index.ts`, base].find((c) => c in sources)
}

/** The static imports of a module (`import x from`, `export ... from`), not `import type` nor `import()`. */
const staticImports = (source: string): string[] =>
  [...source.matchAll(/^(?:import|export)\s+(?!type\b)[^'"]*?from\s+'([^']+)'/gm)]
    .map(([, spec]) => spec ?? '')
    .concat([...source.matchAll(/^import\s+'([^']+)'/gm)].map(([, spec]) => spec ?? ''))

const reachable = (root: string): Set<string> => {
  expect(root in sources, root).toBe(true)
  const seen = new Set<string>()
  const queue = [root]
  while (queue.length > 0) {
    const file = queue.pop()!
    if (seen.has(file)) continue
    seen.add(file)
    for (const spec of staticImports(sources[file] ?? '')) {
      const next = resolve(file, spec)
      if (next !== undefined) queue.push(next)
    }
  }
  return seen
}

const EAGER = /^lib\/particles\/(?:scenes\.ts|ambiances\/index\.ts|guest\/index\.ts)$/
const ONE_AMBIANCE =
  /^lib\/particles\/(?:ambiances|guest)\/(?:veillee|flocons|minuit|champagne|eventslide|guinguette|riviera|champs|bivouac|cabaret|noces|billetdoux|sortilege)\.ts$/

describe('the decor a page downloads', () => {
  it('finds the modules it walks (the walk itself is not vacuous)', () => {
    const fromGuest = reachable('design-system/components/GuestFx.tsx')
    expect([...fromGuest].some((f) => f.endsWith('guest/keys.ts'))).toBe(true)
    const fromLayer = reachable('design-system/components/GuestFxLayer.tsx')
    expect([...fromLayer].some((f) => f.endsWith('buildScene.ts'))).toBe(true)
    expect([...fromLayer].some((f) => f.endsWith('loadAmbiance.ts'))).toBe(true)
    expect([...fromLayer].some((f) => f.endsWith('guest/scene.ts'))).toBe(true)
    // And it would see an eager import: the registry reaches every ambiance.
    const fromRegistry = [...reachable('lib/particles/ambiances/index.ts')]
    expect(fromRegistry.filter((f) => ONE_AMBIANCE.test(f))).toHaveLength(13)
  })

  it.each([
    'design-system/components/GuestFx.tsx',
    'design-system/components/GuestFxLayer.tsx',
    'design-system/components/FxLayer.tsx',
  ])('%s reaches no eager registry and no ambiance’s scenes by a static import', (root) => {
    const files = [...reachable(root)]
    expect(files.filter((f) => EAGER.test(f) || ONE_AMBIANCE.test(f))).toEqual([])
  })

  it('keeps the wall off the eager registry, so a wall downloads its own ambiance and not all thirteen', () => {
    // The moments still borrow a sprite from cabaret (`cone`) and noces (`halo`), so only the
    // registry and the eager scenes are held out here.
    const files = [
      ...reachable('features/wall/WallPage.tsx'),
      ...reachable('features/wall/momentFinale.ts'),
    ]
    expect(files.filter((f) => EAGER.test(f))).toEqual([])
  })

  it('keeps the particle engine out of the guest page’s first download', () => {
    const files = [...reachable('design-system/components/GuestFx.tsx')]
    expect(
      files.filter((f) => /GuestFxLayer|FxLayer\.tsx|buildScene|effects|sprites/.test(f)),
    ).toEqual([])
  })
})

describe('the lazy registries', () => {
  it('answers the garland rule as each ambiance declares it, without loading it', () => {
    for (const key of FX_AMBIANCES) {
      const entry: AmbianceFx = AMBIANCES[key]
      expect(hidesStaticGarland(key), key).toBe(entry.hidesStaticGarland === true)
    }
  })

  it('hands out each wall ambiance with the caps of the eager table, its burst confined', async () => {
    for (const key of FX_AMBIANCES) {
      const loaded = await loadAmbiance(key)
      expect(peekAmbiance(key)).toBe(loaded)
      expect(loaded.ambient).toEqual(AMBIANCES[key].ambient)
      expect(loaded.burst).toBe(AMBIANCES[key].burst)
      expect(loaded.palette).toEqual(AMBIANCES[key].palette)
    }
    // `confined` wraps the builder's own `fire`: the raw one would let a burst leave its tile.
    expect((await loadAmbiance('veillee')).fire).not.toBe(veilleeFx.fire)
  })

  it('hands out each phone decor as the eager table has it', async () => {
    for (const key of GUEST_WAHOU_AMBIANCES) {
      const loaded = await loadGuestDecor(key)
      expect(peekGuestDecor(key)).toBe(loaded)
      expect(loaded).toBe(GUEST_DECOR[key])
    }
  })
})
